#include "buffers.h"
#include "rays.h"
#include <optix.h>
#include <optix_function_table_definition.h>
#include <optix_stubs.h>
#include <optix_stack_size.h>
#include <fstream>
#include <iterator>
#include <string>

#define OX(call) do { auto rc=(call); if(rc!=OPTIX_SUCCESS) {std::fprintf(stderr,"%s: %s\n",#call,optixGetErrorName(rc)); std::exit(3);} }while(0)
struct alignas(OPTIX_SBT_RECORD_ALIGNMENT) Record { char data[OPTIX_SBT_RECORD_HEADER_SIZE]; };

// 一轮只建一次三角形加速结构。所有图块和反弹轮次复用管线与启动参数。
static OptixDeviceContext ctx;
static OptixModule mod;
static OptixPipeline pipeline;
static OptixProgramGroup groups[3];
static OptixShaderBindingTable sbt{};
static char* gas;
static Params* params;
static Record* table;

void initTrace(const Beam* beams,Hit* out,const V* verts,int vcount) {
    OX(optixInit());
    OptixDeviceContextOptions opts{};
    opts.logCallbackFunction=[](unsigned,const char* tag,const char* msg,void*) {std::fprintf(stderr,"[%s] %s\n",tag,msg);};
    opts.logCallbackLevel=2;
    OX(optixDeviceContextCreate(nullptr,&opts,&ctx));
    OX(optixDeviceContextSetCacheEnabled(ctx,0));
    // 几何顺序与 scene.bin 完全一致，命中编号可直接传给现有的 lookup()。
    CUdeviceptr vb=(CUdeviceptr)gpu<V>(vcount,verts);
    unsigned flag=OPTIX_GEOMETRY_FLAG_DISABLE_ANYHIT;
    OptixBuildInput in{};
    in.type=OPTIX_BUILD_INPUT_TYPE_TRIANGLES;
    auto& t=in.triangleArray;
    t.vertexFormat=OPTIX_VERTEX_FORMAT_FLOAT3;
    t.vertexBuffers=&vb;
    t.numVertices=vcount;
    t.vertexStrideInBytes=sizeof(V);
    t.flags=&flag;
    t.numSbtRecords=1;
    OptixAccelBuildOptions build{};
    build.buildFlags=OPTIX_BUILD_FLAG_PREFER_FAST_TRACE;
    build.operation=OPTIX_BUILD_OPERATION_BUILD;
    OptixAccelBufferSizes sizes{};
    OX(optixAccelComputeMemoryUsage(ctx,&build,&in,1,&sizes));
    auto scratch=gpu<char>(sizes.tempSizeInBytes);
    gas=gpu<char>(sizes.outputSizeInBytes);
    OptixTraversableHandle handle;
    OX(optixAccelBuild(ctx,0,&build,&in,1,(CUdeviceptr)scratch,sizes.tempSizeInBytes,
        (CUdeviceptr)gas,sizes.outputSizeInBytes,&handle,nullptr,0));
    CUDA(cudaDeviceSynchronize());
    CUDA(cudaFree(scratch));
    CUDA(cudaFree((void*)vb));

    OptixModuleCompileOptions mc{};
    OptixPipelineCompileOptions pc{};
    pc.traversableGraphFlags=OPTIX_TRAVERSABLE_GRAPH_FLAG_ALLOW_SINGLE_GAS;
    pc.usesPrimitiveTypeFlags=OPTIX_PRIMITIVE_TYPE_FLAGS_TRIANGLE;
    pc.numPayloadValues=4;
    pc.numAttributeValues=2;
    pc.pipelineLaunchParamsVariableName="params";
    pc.pipelineLaunchParamsSizeInBytes=sizeof(Params);
    std::ifstream f("visibility.ptx");
    std::string text{std::istreambuf_iterator<char>(f),{}};
    OX(optixModuleCreate(ctx,&mc,&pc,text.data(),text.size(),nullptr,nullptr,&mod));
    OptixProgramGroupDesc desc[3]{};
    desc[0].kind=OPTIX_PROGRAM_GROUP_KIND_RAYGEN;
    desc[0].raygen.module=mod;
    desc[0].raygen.entryFunctionName="__raygen__visibility";
    desc[1].kind=OPTIX_PROGRAM_GROUP_KIND_MISS;
    desc[1].miss.module=mod;
    desc[1].miss.entryFunctionName="__miss__empty";
    desc[2].kind=OPTIX_PROGRAM_GROUP_KIND_HITGROUP;
    desc[2].hitgroup.moduleCH=mod;
    desc[2].hitgroup.entryFunctionNameCH="__closesthit__surface";
    OptixProgramGroupOptions pg{};
    OX(optixProgramGroupCreate(ctx,desc,3,&pg,nullptr,nullptr,groups));
    OptixPipelineLinkOptions link{};
    link.maxTraceDepth=1;
    link.maxTraversableGraphDepth=1;
    OX(optixPipelineCreate(ctx,&pc,&link,groups,3,nullptr,nullptr,&pipeline));
    Record records[3]{};
    OptixStackSizes stack{};
    for(int i=0;i<3;i++) {
        OX(optixUtilAccumulateStackSizes(groups[i],&stack,pipeline));
        OX(optixSbtRecordPackHeader(groups[i],&records[i]));
    }
    unsigned a,b,c;
    OX(optixUtilComputeStackSizes(&stack,1,0,0,&a,&b,&c));
    OX(optixPipelineSetStackSize(pipeline,a,b,c,1));
    table=gpu<Record>(3,records);
    sbt.raygenRecord=(CUdeviceptr)table;
    sbt.missRecordBase=(CUdeviceptr)(table+1);
    sbt.missRecordCount=1; sbt.missRecordStrideInBytes=sizeof(Record);
    sbt.hitgroupRecordBase=(CUdeviceptr)(table+2);
    sbt.hitgroupRecordCount=1; sbt.hitgroupRecordStrideInBytes=sizeof(Record);
    Params args[]={{handle,beams,out,0},{handle,beams,out,1}};
    params=gpu<Params>(2,args);
    std::printf("OptiX %d, triangle GAS %zu bytes\n",OPTIX_VERSION,sizes.outputSizeInBytes);
}

void shoot(int count,bool shadows) {
    OX(optixLaunch(pipeline,0,(CUdeviceptr)(params+int(shadows)),sizeof(Params),&sbt,count,1,1));
}

void closeTrace() {
    OX(optixPipelineDestroy(pipeline));
    for (auto g:groups) OX(optixProgramGroupDestroy(g));
    OX(optixModuleDestroy(mod));
    OX(optixDeviceContextDestroy(ctx));
    CUDA(cudaFree(params)); CUDA(cudaFree(table)); CUDA(cudaFree(gas));
}
