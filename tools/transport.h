#pragma once
#include <cmath>

#ifdef __CUDACC__
#define BAKE __host__ __device__ inline
#else
#define BAKE inline
#endif

// CPU 与 CUDA 共用几何格式、求交区间和反射权重，位置单位为米。
constexpr int circuits = 13;
constexpr float tau = 6.28318530718f;
struct V {
    float x,y,z;
    BAKE float operator[](int d) const { return d==0 ? x : d==1 ? y : z; }
    BAKE V operator+(V b) const { return {x+b.x,y+b.y,z+b.z}; }
    BAKE V operator-(V b) const { return {x-b.x,y-b.y,z-b.z}; }
    BAKE V operator*(V b) const { return {x*b.x,y*b.y,z*b.z}; }
    BAKE V operator*(float s) const { return {x*s,y*s,z*s}; }
};
BAKE float dot(V a, V b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
BAKE V cross(V a, V b) { return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x}; }
BAKE V unit(V v) { return v * (1.f/sqrtf(fmaxf(1e-25f,dot(v,v)))); }
BAKE V tangent(V n) { return unit(fabsf(n.x)>.75f ? V{n.y,-n.x,0} : V{0,n.z,-n.y}); }
BAKE V lo(V a,V b) { return {fminf(a.x,b.x),fminf(a.y,b.y),fminf(a.z,b.z)}; }
BAKE V hi(V a,V b) { return {fmaxf(a.x,b.x),fmaxf(a.y,b.y),fmaxf(a.z,b.z)}; }
BAKE float clamp01(float x) { return fminf(1.f,fmaxf(0.f,x)); }
BAKE float luma(V v) { return dot(v,{.22f,.7f,.08f}); }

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
    BAKE bool touches(V p, V inv, float far) const {
        V s=(a-p)*inv,t=(b-p)*inv;
        V f=hi(s,t),n=lo(s,t);
        return fmaxf(fmaxf(n.x,n.y),fmaxf(n.z,0.f)) <= fminf(fminf(f.x,f.y),fminf(f.z,far));
    }
};
struct Shape { V p,ab,ac; int id; };
struct Node { Box box; int from=0,count=0,left=0,right=0,axis=0; };
struct Hit { float t,u=0,v=0; int id=-1; };
struct Sample {
    V p,n,ng;
    int id;
    float phase;
};
struct Irradiance {
    // 能量按方向和回路独立求解，另用两组 RGB 追踪自然光和室内灯的反射色。
    V sky{}, solar{}, artificial{};
    float lamp[circuits]={},sun[4]={};
    BAKE void add(const Irradiance &b,float s) {
        sky=sky+b.sky*s;
        solar=solar+b.solar*s;
        artificial=artificial+b.artificial*s;
        for (int i=0;i<4;i++) sun[i]+=b.sun[i]*s;
        for (int i=0;i<circuits;i++) lamp[i]+=b.lamp[i]*s;
    }
};

struct Direction {
    V day{}, lamp{};
    BAKE void add(const Direction &b,float s) {
        day=day+b.day*s;
        lamp=lamp+b.lamp*s;
    }
};

BAKE bool intersect(V p,V dir,const Shape& s,Hit &h) {
    V a=cross(dir,s.ac);
    float det=dot(s.ab,a);
    if (fabsf(det)<1e-10f) return false;
    V b=p-s.p;
    float u=dot(b,a)/det;
    if (u<0 || u>1) return false;
    V c=cross(b,s.ab);
    float v=dot(dir,c)/det;
    if (v<0 || u+v>1) return false;
    float t=dot(s.ac,c)/det;
    if (t<.0002f || t>=h.t) return false;
    h={t,u,v,s.id};
    return true;
}
template<bool shadow>
BAKE Hit traceScene(V p,V dir,float limit,const Node *nodes,const Shape *shapes) {
    Hit h{limit};
    V inv={1.f/dir.x,1.f/dir.y,1.f/dir.z};
    int stack[80],size=1;
    stack[0]=0;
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
            if (intersect(p,dir,shapes[i],h) && shadow) return h;
        }
    }
    return h;
}

BAKE int targetTexel(const Tri& t,Hit h,int width) {
    int x=int(t.a.u+(t.b.u-t.a.u)*h.u+(t.c.u-t.a.u)*h.v+.5f);
    int y=int(t.a.v+(t.b.v-t.a.v)*h.u+(t.c.v-t.a.v)*h.v+.5f);
    return y*width+x;
}
BAKE V environment(float y) {
    if (y>0) return V{.83f,.94f,1.1f}*(.63f+.48f*y);
    return {.26f,.245f,.18f};
}
BAKE void scatter(Irradiance& e,V rho) {
    e.sky=e.sky*rho;
    e.solar=e.solar*rho;
    e.artificial=e.artificial*rho;
    float reflectance=luma(rho);
    for (auto &k:e.lamp) k*=reflectance;
    for (auto &k:e.sun) k*=reflectance;
}

struct Emitter { V d,a,b; float power; };
BAKE Emitter emitter(const Sample& s,const Light& l) {
    V d=l.p-s.p;
    float r2=dot(d,d);
    float range=l.type==1 ? 12.f : 49.f;
    if (r2>range || dot(d,s.n)<=0 || dot(d,s.ng)<0) return {};
    V axis=d*(1/sqrtf(r2));
    float cone=l.type==1 ? 1.f : (.075f+.925f*clamp01(axis.y*1.9f+.14f));
    float fade=1-r2/range;
    float value=l.watts*cone*dot(s.n,axis)*fade*fade/(r2+.13f);
    if (value<.00075f) return {};
    V x=tangent(axis),y=cross(axis,x);
    float co=cosf(s.phase),si=sinf(s.phase);
    return {d,(x*co+y*si)*l.radius,(y*co-x*si)*l.radius,value};
}
#undef BAKE
