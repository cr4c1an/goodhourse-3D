#pragma once
#include <cuda_runtime.h>
#include <cstdio>
#include <cstdlib>
#include <vector>

#define CUDA(call) do { auto rc=(call); if (rc!=cudaSuccess) { std::fprintf(stderr,"%s: %s\n",#call,cudaGetErrorString(rc)); std::exit(2); }} while(0)

template<class T> T* gpu(size_t n,const void* data=nullptr) {
    T* p;
    CUDA(cudaMalloc(&p,n*sizeof(T)));
    if (data) CUDA(cudaMemcpy(p,data,n*sizeof(T),cudaMemcpyHostToDevice));
    return p;
}
template<class T> struct Buffer {
    T* p;
    explicit Buffer(size_t n):p(gpu<T>(n)) {}
    explicit Buffer(const std::vector<T>& v):p(gpu<T>(v.size(),v.data())) {}
    Buffer(const Buffer&)=delete;
    Buffer& operator=(const Buffer&)=delete;
    ~Buffer() { CUDA(cudaFree(p)); }
    void read(std::vector<T>& v) {
        CUDA(cudaMemcpy(v.data(),p,v.size()*sizeof(T),cudaMemcpyDeviceToHost));
    }
};
