#include <cuda_runtime.h>
#include "rays.h"
#include <optix.h>

extern "C" { __constant__ Params params; }
extern "C" __global__ void __raygen__visibility() {
    unsigned i=optixGetLaunchIndex().x;
    const auto ray=params.beams[i];
    if (ray.limit<=.0002f) { params.hits[i]={0,0,0,-2}; return; }
    unsigned t=__float_as_uint(ray.limit),u=0,v=0,id=~0u;
    unsigned flags=OPTIX_RAY_FLAG_DISABLE_ANYHIT;
    if (params.shadow) flags|=OPTIX_RAY_FLAG_TERMINATE_ON_FIRST_HIT;
    optixTrace(params.gas,make_float3(ray.p.x,ray.p.y,ray.p.z),make_float3(ray.d.x,ray.d.y,ray.d.z),
        .0002f,ray.limit,0.f,255,flags,0,1,0,t,u,v,id);
    params.hits[i]={__uint_as_float(t),__uint_as_float(u),__uint_as_float(v),int(id)};
}
extern "C" __global__ void __miss__empty() {}
extern "C" __global__ void __closesthit__surface() {
    float2 uv=optixGetTriangleBarycentrics();
    optixSetPayload_0(__float_as_uint(optixGetRayTmax()));
    optixSetPayload_1(__float_as_uint(uv.x));
    optixSetPayload_2(__float_as_uint(uv.y));
    optixSetPayload_3(optixGetPrimitiveIndex());
}
