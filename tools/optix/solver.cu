#include "buffers.h"
#include "rays.h"
#include "solver.h"
#include <algorithm>
#include <chrono>
using namespace std;

// 固定显存上限，按整纹素分块。射线、交点与复核队列在不同批次间复用。
constexpr int capacity=4*1024*1024, lightTile=32768;
constexpr int threads=128;
int blocks(int n) { return (n+threads-1)/threads; }
struct Task { Emitter light; int slot; };
struct Scene {
    const Tri *tri;
    const Node *bvh;
    const Shape *prim,*ordered;
    const int *offset,*other,*grid;
    const Sample *surface;
    int width;
};
struct Field {
    Irradiance *total;
    Direction *direction;
    float *ao;
};

// 在现有 BVH 上按三角形包围盒筛出可能共面的面，保留 0.2 mm 容差。
// 两张表只由固定几何生成，光线与参考结果均不参与。
V face(const Tri& t) { return unit(cross(t.b.p-t.a.p,t.c.p-t.a.p)); }
bool coplanar(int i,int j) {
    auto& a=triangles[i]; auto& b=triangles[j];
    V n=face(a);
    return abs(dot(n,face(b)))>.99999f && abs(dot(n,b.a.p-a.a.p))<=.0002f &&
           abs(dot(n,b.b.p-a.a.p))<=.0002f && abs(dot(n,b.c.p-a.a.p))<=.0002f;
}
void nearPlanes(vector<int>& offsets,vector<int>& neighbors) {
    auto bounds=[](const Tri& t){ Box b; b.grow(t.a.p); b.grow(t.b.p); b.grow(t.c.p); return b; };
    for(int i=0;i<int(triangles.size());i++) {
        offsets.push_back(int(neighbors.size()));
        auto a=bounds(triangles[i]);
        auto touches=[&](const Box& b) {
            V d=lo(a.b,b.b)-hi(a.a,b.a);
            return min(d.x,min(d.y,d.z))>=-.0002f;
        };
        int stack[80]={0},size=1;
        while(size) {
            const auto& node=nodes[stack[--size]];
            if(!touches(node.box)) continue;
            if(!node.count) {
                stack[size++]=node.left;stack[size++]=node.right;
                continue;
            }
            for(int k=node.from;k<node.from+node.count;k++) {
                int j=shapes[k].id;
                if(i!=j && touches(bounds(triangles[j])) && coplanar(i,j)) neighbors.push_back(j);
            }
        }
    }
    offsets.push_back(int(neighbors.size()));
}

// 一个线程筛一个纹素与灯具的组合。回路在最后按固定顺序相加。
__global__ void collect(const Sample *pts,int count,const Light *lamps,int n,Task *tasks,int *size) {
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if (i>=count*n) return;
    Emitter e=emitter(pts[i/n],lamps[i%n]);
    if (e.power>0) tasks[atomicAdd(size,1)]={e,i};
}
__global__ void lampRays(const Sample *pts,int n,const Task *tasks,const V *disk,int spp,int count,Beam *rays) {
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if (i>=count*spp) return;
    auto &task=tasks[i/spp];
    auto &e=task.light;
    V v=disk[i%spp],wi=e.d+e.a*v.x+e.b*v.y;
    rays[i]={pts[task.slot/n].p,unit(wi),sqrtf(dot(wi,wi))-.002f};
}
__device__ float sum(float v) {
    for (int k=16;k;k>>=1) v+=__shfl_down_sync(0xffffffff,v,k);
    return v;
}
__device__ V sum(V v) { return {sum(v.x),sum(v.y),sum(v.z)}; }
__global__ void powerAt(const Task *tasks,int spp,int count,const Hit *hits,float *powers) {
    int i=(blockIdx.x*blockDim.x+threadIdx.x)/32,lane=threadIdx.x%32;
    if (i>=count) return;
    float open=0;
    for (int j=lane;j<spp;j+=32) open+=hits[i*spp+j].id<0;
    open=sum(open);
    if (!lane) powers[tasks[i].slot]=tasks[i].light.power*open/spp;
}
__global__ void solarRays(const Sample *pts,int count,const V *solar,Beam *rays) {
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if (i>=4*count) return;
    V d=solar[i%4];
    rays[i]={pts[i/4].p,d,dot(pts[i/4].n,d)>0?40.f:0.f};
}
__global__ void directLight(const Sample *pts,int count,const Light *lamps,int n,const float *powers,
                            const V *sun,const Hit *hits,Field field,int start) {
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if (i>=count) return;
    Irradiance e{};
    Direction dir{};
    for (int j=0;j<n;j++) {
        float p=powers[i*n+j];
        if (p<=0) continue;
        e.lamp[int(lamps[j].room)]+=p;
        e.artificial=e.artificial+V{p,p,p};
        dir.lamp=dir.lamp+unit(lamps[j].p-pts[i].p)*p;
    }
    for (int j=0;j<4;j++) if (hits[4*i+j].id==-1) {
        float k=dot(pts[i].n,sun[j]);
        e.sun[j]=k;
        e.solar=e.solar+V{k,k,k}*.25f;
    }
    field.total[start+i]=e;
    field.direction[start+i]=dir;
}

struct Basis { V u,v; };
__global__ void hemisphere(const Sample *pts,const Basis *basis,const V *dome,int spp,int count,Beam *rays) {
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if (i>=count*spp) return;
    int j=i/spp;
    const auto &s=pts[j];
    V v=dome[i%spp],d=basis[j].u*v.x+basis[j].v*v.y+s.n*v.z;
    rays[i]={s.p,d,dot(d,s.ng)<0 ? 0.f:48.f};
}

// 共面接触处可能有多个等距最近面。先精确重算重心坐标，只把歧义光线交给原 BVH。
// 队列和结果均在卡上，不拉回 CPU 排序或等待。
__global__ void classify(Scene scene,const Beam *rays,Hit *hits,int n,int *queue) {
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if (i>=n || hits[i].id<0) return;
    const auto r=rays[i];
    int id=hits[i].id;
    Hit h{r.limit};
    bool retry=!intersect(r.p,r.d,scene.ordered[id],h) || fabsf(h.t-hits[i].t)>.0002f;
    Hit alt{h.t+.0002f};
    for (int j=scene.offset[id];!retry && j<scene.offset[id+1];j++)
        retry=intersect(r.p,r.d,scene.ordered[scene.other[j]],alt);
    if (retry) queue[1+atomicAdd(queue,1)]=i;
    else hits[i]=h;
}
__global__ void correct(Scene scene,const Beam *rays,Hit *hits,const int *queue) {
    int j=blockIdx.x*blockDim.x+threadIdx.x;
    if (j>=queue[0]) return;
    int i=queue[1+j];
    const auto r=rays[i];
    hits[i]=traceScene<false>(r.p,r.d,r.limit,scene.bvh,scene.prim);
}

// 一个 warp 汇总一个纹素。第零轮保留天光和灯具直射，太阳直射只作为下轮的输入。
// 后续只传播上一轮增量，两个缓冲交换，避免保存数百 GiB 的射线与索引。
template<bool sky>
__global__ void gather(Scene scene,const Beam *rays,const Hit *hits,int spp,int count,int start,
                       const Irradiance *previous,Irradiance *next,Field field) {
    int i=(blockIdx.x*blockDim.x+threadIdx.x)/32,lane=threadIdx.x%32;
    if (i>=count) return;
    Irradiance e{};
    Direction dir{};
    float open=0;
    for (int j=lane;j<spp;j+=32) {
        int k=i*spp+j;
        Hit h=hits[k];
        if (h.id==-2) continue;
        V d=rays[k].d;
        if (sky) {
            float t=clamp01(h.t/.55f);
            open+=t*(2-t);
            if (h.id>=0) continue;
            V c=environment(d.y);
            e.sky=e.sky+c;
            dir.day=dir.day+d*luma(c);
        } else if (h.id>=0) {
            int s=scene.grid[targetTexel(scene.tri[h.id],h,scene.width)];
            if (s<0 || dot(scene.surface[s].ng,d)>=0) continue;
            Irradiance b=previous[s];
            e.add(b,1);
            dir.day=dir.day+d*luma(b.sky+b.solar);
            dir.lamp=dir.lamp+d*luma(b.artificial);
        }
    }
    e.sky=sum(e.sky);
    if (sky) open=sum(open);
    else {
        e.solar=sum(e.solar);
        e.artificial=sum(e.artificial);
        for (auto &x:e.lamp) x=sum(x);
        for (auto &x:e.sun) x=sum(x);
        dir.lamp=sum(dir.lamp);
    }
    dir.day=sum(dir.day);
    if (lane) return;
    int id=start+i;
    float inv=1.f/spp;
    Irradiance step{};
    step.add(e,inv);
    field.direction[id].add(dir,inv);
    if (sky) {
        field.ao[id]=open*inv;
        step.add(field.total[id],1);
        field.total[id]=step;
        field.total[id].solar={};
        for(auto &k:field.total[id].sun) k=0;
    } else field.total[id].add(step,1);
    scatter(step,scene.tri[scene.surface[id].id].diffuse);
    next[id]=step;
}

long long direct(Scene scene,Field field,Beam* rays,Hit* hits,int n,int spp,const V* solar) {
    int sources=lights.size(), last=lightTile*sources;
    Buffer<Light> lamps(lights);
    Buffer<V> disk(fibonacci(spp)),sun(4);
    CUDA(cudaMemcpy(sun.p,solar,4*sizeof(V),cudaMemcpyHostToDevice));
    Buffer<Task> tasks(last);
    Buffer<float> powers(last);
    Buffer<int> size(1);
    long long total=0;
    for (int start=0;start<n;start+=lightTile) {
        int count=min(lightTile,n-start),active;
        auto pts=scene.surface+start;
        CUDA(cudaMemsetAsync(size.p,0,sizeof(int)));
        CUDA(cudaMemsetAsync(powers.p,0,count*sources*sizeof(float)));
        collect<<<blocks(count*sources),threads>>>(pts,count,lamps.p,sources,tasks.p,size.p);
        CUDA(cudaMemcpy(&active,size.p,sizeof(int),cudaMemcpyDeviceToHost));
        for (int j=0;j<active;j+=capacity/spp) {
            int batch=min(capacity/spp,active-j);
            lampRays<<<blocks(batch*spp),threads>>>(pts,sources,tasks.p+j,disk.p,spp,batch,rays);
            shoot(batch*spp,true);
            powerAt<<<blocks(batch*32),threads>>>(tasks.p+j,spp,batch,hits,powers.p);
        }
        solarRays<<<blocks(4*count),threads>>>(pts,count,sun.p,rays);
        shoot(4*count,true);
        directLight<<<blocks(count),threads>>>(pts,count,lamps.p,sources,powers.p,sun.p,hits,field,start);
        total+=1LL*active*spp;
    }
    return total;
}

vector<Irradiance> solveGpu(const vector<int>& budget,const V* solar) {
    auto begin=chrono::steady_clock::now();
    auto elapsed=[&]{return chrono::duration<double>(chrono::steady_clock::now()-begin).count();};
    CUDA(cudaSetDevice(0));
    cudaDeviceProp device{};
    CUDA(cudaGetDeviceProperties(&device,0));
    printf("CUDA %d, %s, SM %d.%d\n",CUDART_VERSION,device.name,device.major,device.minor);
    int n=samples.size();
    vector<V> vertices;
    vertices.reserve(triangles.size()*3);
    for(auto& t:triangles) {
        vertices.push_back(t.a.p); vertices.push_back(t.b.p); vertices.push_back(t.c.p);
    }
    Buffer<Beam> beams(capacity);
    Buffer<Hit> hits(capacity);
    Buffer<int> queue(capacity+1);
    initTrace(beams.p,hits.p,vertices.data(),vertices.size());

    vector<Shape> ordered(shapes.size());
    for(auto& s:shapes) ordered[s.id]=s;
    vector<int> offsets,neighbors;
    nearPlanes(offsets,neighbors);
    Buffer<Tri> tri(triangles);
    Buffer<Node> bvh(nodes);
    Buffer<Shape> prim(shapes),ids(ordered);
    Buffer<int> base(offsets),other(neighbors),index(grid);
    Buffer<Sample> surface(samples);
    Scene scene{tri.p,bvh.p,prim.p,ids.p,base.p,other.p,index.p,surface.p,width};
    Buffer<Irradiance> total(n),prev(n),next(n);
    Buffer<Direction> incident(n);
    Buffer<float> visibility(n);
    Field field{total.p,incident.p,visibility.p};
    Buffer<Basis> frame(n);
    {
        vector<Basis> tangentFrame(n);
        #pragma omp parallel for
        for (int i=0;i<n;i++) {
            const auto &s=samples[i];
            V x=tangent(s.n),y=cross(s.n,x);
            float co=cosf(s.phase),si=sinf(s.phase);
            tangentFrame[i]={x*co+y*si,y*co-x*si};
        }
        CUDA(cudaMemcpy(frame.p,tangentFrame.data(),n*sizeof(Basis),cudaMemcpyHostToDevice));
    }
    size_t freeMem,totalMem;
    CUDA(cudaMemGetInfo(&freeMem,&totalMem));
    printf("geometry %.3fs, %zu coplanar pairs, %zu MiB used of %zu MiB\n",
        elapsed(),neighbors.size(),(totalMem-freeMem)>>20,totalMem>>20);
    fflush(stdout);
    int disk=clamp(budget[0]/5,4,192);
    long long shadows=direct(scene,field,beams.p,hits.p,n,disk,solar);
    CUDA(cudaDeviceSynchronize());
    printf("lamps %lld disk rays + %d sun tests, %.3fs cumulative\n",shadows,4*n,elapsed());
    fflush(stdout);

    for (int pass=0;pass<int(budget.size());pass++) {
        int spp=budget[pass],batch=capacity/spp;
        Buffer<V> dome(fibonacci(spp));
        double timer=elapsed();
        for (int start=0,k=0;start<n;start+=batch,k++) {
            int count=min(batch,n-start),size=count*spp;
            hemisphere<<<blocks(size),threads>>>(surface.p+start,frame.p+start,dome.p,spp,count,beams.p);
            shoot(size,false);
            // 零轮只看距离，后续轮次按准确编号查询反弹目标。
            if (pass) {
                CUDA(cudaMemsetAsync(queue.p,0,sizeof(int)));
                classify<<<blocks(size),threads>>>(scene,beams.p,hits.p,size,queue.p);
                correct<<<blocks(size),threads>>>(scene,beams.p,hits.p,queue.p);
                gather<false><<<blocks(count*32),threads>>>(scene,beams.p,hits.p,spp,count,start,prev.p,next.p,field);
            } else {
                gather<true><<<blocks(count*32),threads>>>(scene,beams.p,hits.p,spp,count,start,nullptr,next.p,field);
            }
            if (k%128==127) {
                CUDA(cudaDeviceSynchronize());
                if (elapsed()-timer>15) {
                    printf("pass %d: %.1f%% %.3fs\n",pass,100.*(start+count)/n,elapsed());
                    fflush(stdout);
                    timer=elapsed();
                }
            }
        }
        CUDA(cudaDeviceSynchronize());
        swap(prev.p,next.p);
        printf("pass %d done: %d spp, %lld directions, %.3fs cumulative\n",pass,spp,1LL*n*spp,elapsed());
        fflush(stdout);
    }
    vector<Irradiance> result(n);
    ao.resize(n);
    directions.resize(n);
    total.read(result);
    visibility.read(ao);
    incident.read(directions);
    closeTrace();
    printf("download complete %.3fs\n",elapsed());
    return result;
}
