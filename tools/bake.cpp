// 住宅离线漫反射传输。只处理固定表面，太阳直射和运动物体仍由 WebGL 计算。
// g++ -std=c++17 -O3 -fopenmp bake.cpp -o bake && OMP_NUM_THREADS=16 ./bake 768 5
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <memory>
#include <random>
#include <vector>
#include <omp.h>
using namespace std;

constexpr int circuits = 13;
constexpr float tau = 6.28318530718f;
struct V {
    float x,y,z;
    float operator[](int d) const { return d==0 ? x : d==1 ? y : z; }
    V operator+(V b) const { return {x+b.x,y+b.y,z+b.z}; }
    V operator-(V b) const { return {x-b.x,y-b.y,z-b.z}; }
    V operator*(V b) const { return {x*b.x,y*b.y,z*b.z}; }
    V operator*(float s) const { return {x*s,y*s,z*s}; }
};
float dot(V a, V b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
V cross(V a, V b) { return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x}; }
V unit(V v) { return v * (1.f/sqrtf(max(1e-25f,dot(v,v)))); }
V tangent(V n) { return unit(abs(n.x)>.75f ? V{n.y,-n.x,0} : V{0,n.z,-n.y}); }
V lo(V a,V b) { return {min(a.x,b.x),min(a.y,b.y),min(a.z,b.z)}; }
V hi(V a,V b) { return {max(a.x,b.x),max(a.y,b.y),max(a.z,b.z)}; }
float clamp01(float x) { return clamp(x,0.f,1.f); }
float luma(V v) { return dot(v,{.22f,.7f,.08f}); }

struct Vertex { V p,n; float u,v; };
struct Tri {
    Vertex a,b,c;
    V diffuse;
    float chart;
};
struct Light { V p; float watts,radius,room,type; };
struct Box {
    V a{1e20f,1e20f,1e20f},b{-1e20f,-1e20f,-1e20f};
    void grow(Box m) { a=lo(a,m.a); b=hi(b,m.b); }
    void grow(V p) { a=lo(a,p); b=hi(b,p); }
    float area() const { V d=b-a; return d.x*d.y+d.y*d.z+d.z*d.x; }
    bool touches(V p, V inv, float far) const {
        V s=(a-p)*inv,t=(b-p)*inv;
        V f=hi(s,t),n=lo(s,t);
        return max(max(n.x,n.y),max(n.z,0.f)) <= min(min(f.x,f.y),min(f.z,far));
    }
};
struct Shape { V p,ab,ac; int id; };
struct Node { Box box; int from=0,count=0,left=0,right=0,axis=0; };
struct Hit { float t,u=0,v=0; int id=-1; };
vector<Tri> triangles;
vector<Shape> shapes;
vector<Node> nodes;

// 沿表面积代价最低的分割面建树。求灯光可见性时遇到第一个遮挡即返回。
int build(int from,int end) {
    int pos=nodes.size();
    nodes.emplace_back();
    Node &node=nodes[pos];
    Box centers;
    auto bounds=[](const Shape& s) { return Box{lo(s.p,s.p+lo(s.ab,s.ac)),hi(s.p,s.p+hi(s.ab,s.ac))}; };
    for (int i=from;i<end;i++) {
        Box b=bounds(shapes[i]);
        node.box.grow(b);
        centers.grow(b.a+b.b);
    }
    node.from=from; node.count=end-from;
    if (node.count<=4) return pos;
    constexpr int bins=12;
    float cost=node.count*node.box.area(),split=0;
    int best=-1;
    for (int d=0;d<3;d++) {
        float span=centers.b[d]-centers.a[d];
        if (span<1e-5f) continue;
        Box bin[bins],l,r;
        int count[bins]={},nl=0,nr=0;
        float prefix[bins]={};
        for (int i=from;i<end;i++) {
            auto b=bounds(shapes[i]);
            int k=min(bins-1,int((b.a[d]+b.b[d]-centers.a[d])*bins/span));
            bin[k].grow(b); count[k]++;
        }
        for (int i=0;i<bins-1;i++) {
            l.grow(bin[i]); nl+=count[i];
            if (nl) prefix[i]=l.area()*nl;
        }
        for (int i=bins-1;i>0;i--) {
            r.grow(bin[i]); nr+=count[i];
            if (!nr || nr==node.count) continue;
            float score=prefix[i-1]+r.area()*nr;
            if (score<cost) {
                cost=score; best=d; split=centers.a[d]+span*i/bins;
            }
        }
    }
    if (best<0) return pos;
    int mid=partition(shapes.begin()+from,shapes.begin()+end,[&](const Shape &s) {
        Box b=bounds(s); return b.a[best]+b.b[best]<split;
    })-shapes.begin();
    if (mid==from || mid==end) return pos;
    node.axis=best; node.count=0;
    node.left=build(from,mid);
    node.right=build(mid,end);
    return pos;
}
template<bool shadow>
Hit trace(V p,V dir,float limit) {
    Hit h{limit};
    V inv={1.f/dir.x,1.f/dir.y,1.f/dir.z};
    int stack[80]={0},size=1;
    while (size) {
        const Node &node=nodes[stack[--size]];
        if (!node.box.touches(p,inv,h.t)) continue;
        if (!node.count) {
            bool rev=dir[node.axis]<0;
            stack[size++]=rev?node.left:node.right;
            stack[size++]=rev?node.right:node.left;
            continue;
        }
        for (int i=node.from;i<node.from+node.count;i++) {
            const Shape &s=shapes[i];
            V a=cross(dir,s.ac);
            float det=dot(s.ab,a);
            if (abs(det)<1e-10f) continue;
            V b=p-s.p;
            float u=dot(b,a)/det;
            if (u<0 || u>1) continue;
            V c=cross(b,s.ab);
            float v=dot(dir,c)/det;
            if (v<0 || u+v>1) continue;
            float t=dot(s.ac,c)/det;
            if (t<.0002f || t>=h.t) continue;
            h={t,u,v,s.id};
            if (shadow) return h;
        }
    }
    return h;
}

struct Sample {
    V p,n,ng;
    int id;
    float phase;
};
struct Irradiance {
    // 能量按方向和回路独立求解，另用两组 RGB 追踪自然光和室内灯的反射色。
    V sky{}, solar{}, artificial{};
    float lamp[circuits]={},sun[4]={};
    void add(const Irradiance &b,float s) {
        sky=sky+b.sky*s;
        solar=solar+b.solar*s;
        artificial=artificial+b.artificial*s;
        for (int i=0;i<4;i++) sun[i]+=b.sun[i]*s;
        for (int i=0;i<circuits;i++) lamp[i]+=b.lamp[i]*s;
    }
};
vector<Sample> samples;
vector<int> texels;
vector<int> grid;
vector<float> ao;
vector<Light> lights;
struct Corner { float u,v,chart; };
vector<Corner> corners;
int width,charts,rays;
int chart(int s) { return int(triangles[samples[s].id].chart); }

// 光栅化时取最近三角内的实际表面点。细腿和收边即使窄于一个像素也有采样。
void rasterize() {
    struct Cover { int id=-1; float u=0,v=0,d=1.02f; };
    vector<Cover> cover(width*width);
    for (int i=0;i<int(triangles.size());i++) {
        auto &t=triangles[i];
        float x=t.a.u,y=t.a.v,bx=t.b.u-x,by=t.b.v-y,cx=t.c.u-x,cy=t.c.v-y;
        float det=bx*cy-by*cx;
        if (abs(det)<1e-9f) continue;
        int minx=floorf(min({x,t.b.u,t.c.u})),maxx=ceilf(max({x,t.b.u,t.c.u}));
        int miny=floorf(min({y,t.b.v,t.c.v})),maxy=ceilf(max({y,t.b.v,t.c.v}));
        for (int j=miny;j<=maxy;j++) for (int k=minx;k<=maxx;k++) {
            auto &c=cover[j*width+k];
            if (c.d==0) continue;
            float dx=k-x,dy=j-y;
            float u=(dx*cy-dy*cx)/det,v=(bx*dy-by*dx)/det;
            if (u>=0 && v>=0 && u+v<=1.f) { c={i,u,v,0}; continue; }
            auto project=[&](float a,float b) {
                float ex=dx-a*bx-b*cx,ey=dy-a*by-b*cy;
                float d=ex*ex+ey*ey;
                if (d<c.d) c={i,a,b,d};
            };
            project(clamp01((dx*bx+dy*by)/(bx*bx+by*by)),0);
            project(0,clamp01((dx*cx+dy*cy)/(cx*cx+cy*cy)));
            float ex=cx-bx,ey=cy-by;
            float f=clamp01(((dx-bx)*ex+(dy-by)*ey)/(ex*ex+ey*ey));
            project(1-f,f);
        }
    }
    grid.assign(width*width,-1);
    minstd_rand rng(37);
    uniform_real_distribution<float> uniform(0,tau);
    samples.reserve(cover.size());
    for (int k=0;k<int(cover.size());k++) {
        auto c=cover[k];
        if (c.id<0) continue;
        auto &t=triangles[c.id];
        float u=c.u*.9998f+.0000667f,v=c.v*.9998f+.0000667f;
        V p=t.a.p*(1-u-v)+t.b.p*u+t.c.p*v;
        V n=unit(t.a.n*(1-u-v)+t.b.n*u+t.c.n*v);
        V ng=unit(cross(t.b.p-t.a.p,t.c.p-t.a.p));
        if (dot(ng,n)<0) ng=ng*(-1);
        grid[k]=samples.size(); texels.push_back(k);
        samples.push_back({p+ng*.0012f,n,ng,c.id,uniform(rng)});
    }
}
int lookup(Hit h,V dir) {
    const Tri &t=triangles[h.id];
    int x=int(t.a.u+(t.b.u-t.a.u)*h.u+(t.c.u-t.a.u)*h.v+.5f);
    int y=int(t.a.v+(t.b.v-t.a.v)*h.u+(t.c.v-t.a.v)*h.v+.5f);
    int s=grid[y*width+x];
    return s>=0 && dot(samples[s].ng,dir)<0 ? s : -1;
}

const V sun[4]={unit({.88f,.45f,.28f}),unit({0,.58f,.82f}),unit({-.88f,.45f,.28f}),unit({0,.96f,.28f})};

// 平方反比衰减的面光源。将遮挡测试分摊到灯面，得到距离相关的半影。
void direct(const Sample &s,Irradiance &e,const vector<V> &disk) {
    const float co=cosf(s.phase),si=sinf(s.phase);
    for (const auto &l:lights) {
        V d=l.p-s.p;
        float r2=dot(d,d);
        float range=l.type==1 ? 12.f : 49.f;
        if (r2>range || dot(d,s.n)<=0 || dot(d,s.ng)<0) continue;
        float r=sqrtf(r2);
        V axis=d*(1/r);
        float cone=l.type==1 ? 1.f : (.075f+.925f*clamp01(axis.y*1.9f+.14f));
        float fade=1-r2/range;
        float value=l.watts*cone*dot(s.n,axis)*fade*fade/(r2+.13f);
        if (value<.00075f) continue;
        V x=tangent(axis),y=cross(axis,x);
        V a=(x*co+y*si)*l.radius,b=(y*co-x*si)*l.radius;
        int lit=0;
        for (auto v:disk) {
            V wi=d+a*v.x+b*v.y;
            if (trace<true>(s.p,unit(wi),sqrtf(dot(wi,wi))-.002f).id<0) lit++;
        }
        float light=value*lit/disk.size();
        e.lamp[int(l.room)]+=light;
        e.artificial=e.artificial+V{light,light,light};
    }
    for (int i=0;i<4;i++) {
        float k=dot(s.n,sun[i]);
        if (k>0 && trace<true>(s.p,sun[i],40).id<0) {
            e.sun[i]=k;
            e.solar=e.solar+V{k,k,k}*.25f;
        }
    }
}
vector<V> fibonacci(int n) {
    vector<V> result;
    for (int i=0;i<n;i++) {
        float r2=(i+.5f)/n,phi=i*2.39996323f;
        result.push_back({sqrtf(r2)*cosf(phi),sqrtf(r2)*sinf(phi),sqrtf(1-r2)});
    }
    return result;
}
void report(const char *stage,double start) {
    printf("%s %.2fs\n",stage,omp_get_wtime()-start); fflush(stdout);
}
vector<Irradiance> solve(int passes) {
    double start=omp_get_wtime();
    int count=samples.size();
    ao.resize(count);
    vector<Irradiance> base(count);
    auto dome=fibonacci(rays),disk=fibonacci(clamp(rays/5,4,64));
    // 每个半球样本保留一次命中，下几次漫反射重用传输关系，无需再遍历 BVH。
    unique_ptr<int[]> links(new int[size_t(count)*rays]);
    #pragma omp parallel for schedule(dynamic,512)
    for (int i=0;i<count;i++) {
        const auto &s=samples[i];
        auto &e=base[i];
        direct(s,e,disk);
        V x=tangent(s.n),y=cross(s.n,x);
        const float co=cosf(s.phase),si=sinf(s.phase);
        V a=x*co+y*si,b=y*co-x*si;
        int *dest=links.get()+size_t(i)*rays;
        float open=0;
        for (int k=0;k<rays;k++) {
            V v=dome[k],d=a*v.x+b*v.y+s.n*v.z;
            dest[k]=-1;
            if (dot(d,s.ng)<0) continue;
            Hit h=trace<false>(s.p,d,48);
            // 短程遮挡独立存储，防止给已衰减过的多次反射再乘一次大范围 AO。
            float t=clamp01(h.t/.55f);
            open+=t*(2-t);
            if (h.id>=0) {
                dest[k]=lookup(h,d);
            } else if (d.y>0) {
                e.sky=e.sky+V{.83f,.94f,1.1f}*(.63f+.48f*d.y);
            } else {
                // 离开住宅后由庭院地表反射的光。
                e.sky=e.sky+V{.26f,.245f,.18f};
            }
        }
        e.sky=e.sky*(1.f/rays);
        ao[i]=open/rays;
    }
    report("direct + visibility",start);
    vector<Irradiance> result=base,next(count);
    for (int pass=0;pass<passes;pass++) {
        #pragma omp parallel for schedule(static)
        for (int i=0;i<count;i++) {
            V rho=triangles[samples[i].id].diffuse;
            result[i].sky=result[i].sky*rho;
            result[i].solar=result[i].solar*rho;
            result[i].artificial=result[i].artificial*rho;
            float reflectance=luma(rho);
            for (auto &k:result[i].lamp) k*=reflectance;
            for (auto &k:result[i].sun) k*=reflectance;
        }
        #pragma omp parallel for schedule(static)
        for (int i=0;i<count;i++) {
            const int *hits=links.get()+size_t(i)*rays;
            Irradiance e=base[i];
            for (int j=0;j<rays;j++) {
                if (hits[j]>=0) e.add(result[hits[j]],1.f/rays);
            }
            next[i]=e;
        }
        result.swap(next);
        report("bounce",start);
    }
    // 只保存太阳的漫反射，直射光由实时太阳和动态阴影提供。
    for (int i=0;i<count;i++) {
        for (int k=0;k<4;k++) result[i].sun[k]-=base[i].sun[k];
        result[i].solar=result[i].solar-base[i].solar;
    }
    return result;
}

using Pixel=array<unsigned char,4>;
unsigned char quant(float x) { return static_cast<unsigned char>(255.f*clamp01(x)+.5f); }
void encode(const vector<Irradiance> &result) {
    vector<Irradiance> sums(charts);
    for (int i=0;i<int(samples.size());i++) sums[chart(i)].add(result[i],1);
    ofstream attrib("charts.bin",ios::binary);
    vector<array<int,2>> rooms(charts);
    auto write=[&](int id,const Irradiance &e) {
        auto [a,b]=rooms[id];
        float energy=max(.001f,luma(e.sky));
        auto tint=[&](float c) { return clamp(int(roundf(8+(c/energy-1)*10)),0,15); };
        unsigned short packed=a+(b<<4)+(tint(e.sky.x)<<8)+(tint(e.sky.z)<<12);
        attrib.write(reinterpret_cast<const char*>(&packed),2);
        for (auto v:e.sun) attrib.put(quant(sqrtf(max(0.f,.5f*v/energy))));
    };
    for (int i=0;i<charts;i++) {
        auto &e=sums[i];
        int a=max_element(e.lamp,e.lamp+circuits)-e.lamp;
        e.lamp[a]=-1;
        int b=max_element(e.lamp,e.lamp+circuits)-e.lamp;
        rooms[i]={a,b};
        write(i,e);
    }
    // 墙面和楼板按顶点平滑颜色与四个方向的反弹光。仅对同一图块内的样本积分。
    for (const auto &p:corners) {
        int id=p.chart;
        Irradiance local{};
        for (int y=max(0,int(p.v)-10);y<=min(width-1,int(p.v)+10);y++)
        for (int x=max(0,int(p.u)-10);x<=min(width-1,int(p.u)+10);x++) {
            int j=grid[y*width+x];
            if (j<0 || chart(j)!=id) continue;
            float dx=x-p.u,dy=y-p.v;
            local.add(result[j],1.f/(1+(.04f*(dx*dx+dy*dy))));
        }
        write(id,local);
    }

    vector<Pixel> pixels(width*width,{0,0,0,255});
    vector<Pixel> bounce(width*width,{0,0,0,255});
    vector<Pixel> chroma(width*width,{128,128,128,128});
    #pragma omp parallel for schedule(static)
    for (int i=0;i<int(samples.size());i++) {
        int k=texels[i],id=chart(i);
        auto [a,b]=rooms[id];
        float sum=0,occ=0,sky=0,la=0,lb=0,weight=0;
        float indirect[4]={};
        V ambient{},artificial{};
        // 双边滤波只在同一展开面内取样，保留墙脚、地毯和桌腿的接触边界。
        for (int dy=-2;dy<=2;dy++) for (int dx=-2;dx<=2;dx++) {
            int z=k+dy*width+dx;
            if (z<0 || z>=width*width) continue;
            int j=grid[z];
            if (j<0 || chart(j)!=id) continue;
            float d=ao[j]-ao[i],radius=float(dx*dx+dy*dy);
            float w=expf(-radius*.26f-14*d*d);
            const auto &e=result[j];
            sky+=w*luma(e.sky);
            ambient=ambient+(e.sky+e.solar)*w;
            artificial=artificial+e.artificial*w;
            for (int c=0;c<4;c++) indirect[c]+=w*e.sun[c];
            sum+=w;
            float local=w*expf(-radius*.31f);
            occ+=local*ao[j];
            la+=local*e.lamp[a];
            lb+=local*e.lamp[b];
            weight+=local;
        }
        // 单独保存四个方向的绝对太阳反射能量。暗处不用除以微小的天光值。
        for (int c=0;c<4;c++) bounce[k][c]=quant(sqrtf(.5f*max(0.f,indirect[c]/sum)));
        bounce[k][3]=255-bounce[k][3];
        // 保存红、蓝相对亮度的色差，绿色由亮度恒等式还原。暗处让噪声趋向中性。
        auto tone=[sum](V c,float channel) {
            float y=luma(c);
            return quant((128+56*clamp((channel-y)/(y+.012f*sum),-1.f,1.4f))/255.f);
        };
        chroma[k]={tone(ambient,ambient.x),tone(ambient,ambient.z),
                   tone(artificial,artificial.x),tone(artificial,artificial.z)};
        pixels[k]={quant(occ/weight),quant(sqrtf(sky/sum)),
                   quant(sqrtf(.25f*la/weight)),quant(1-.64f*sqrtf(.25f*lb/weight))};
    }
    // 复制图块边缘到保护带，避免双线性过滤漏出空白。
    #pragma omp parallel for schedule(static)
    for (int i=0;i<width*width;i++) {
        if (grid[i]>=0) continue;
        for (int d:{1,-1,width,-width,width+1,width-1,1-width,-1-width}) {
            if (i+d>=0 && i+d<width*width && grid[i+d]>=0) {
                pixels[i]=pixels[i+d];
                bounce[i]=bounce[i+d];
                chroma[i]=chroma[i+d];
                break;
            }
        }
    }
    ofstream out("light.rgba",ios::binary);
    out.write(reinterpret_cast<const char*>(pixels.data()),pixels.size()*4);
    ofstream directional("bounce.rgba",ios::binary);
    directional.write(reinterpret_cast<const char*>(bounce.data()),bounce.size()*4);
    ofstream tint("chroma.rgba",ios::binary);
    tint.write(reinterpret_cast<const char*>(chroma.data()),chroma.size()*4);
}

int main(int argc,char **argv) {
    double start=omp_get_wtime();
    ifstream f("scene.bin",ios::binary);
    float info[4];
    if (!f.read(reinterpret_cast<char*>(info),sizeof(info))) return 1;
    width=info[0]; charts=info[2]; lights.resize(info[1]); triangles.resize(info[3]);
    f.read(reinterpret_cast<char*>(lights.data()),lights.size()*sizeof(Light));
    f.read(reinterpret_cast<char*>(triangles.data()),triangles.size()*sizeof(Tri));
    if (!f) return 2;
    Corner p;
    while (f.read(reinterpret_cast<char*>(&p),sizeof(p))) corners.push_back(p);
    rays=argc>1 ? atoi(argv[1]) : 768;
    int passes=argc>2 ? atoi(argv[2]) : 5;
    for (int i=0;i<int(triangles.size());i++) {
        auto &t=triangles[i];
        shapes.push_back({t.a.p,t.b.p-t.a.p,t.c.p-t.a.p,i});
    }
    nodes.reserve(shapes.size()*2);
    build(0,shapes.size());
    rasterize();
    printf("%d px, %zu samples, %d rays, %d passes, %d threads\n",width,samples.size(),rays,passes,omp_get_max_threads());
    report("atlas",start);
    encode(solve(passes));
    report("finish",start);
}
