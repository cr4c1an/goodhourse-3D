#!/usr/bin/env bash
# 从仓库根目录运行 bash tools/optix/build.sh，在 export 下启动 ./bake-rtx。
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SRC="$ROOT/tools/optix"
CUDA_HOME=${CUDA_HOME:-/usr/local/cuda}
CXX=${CXX:-g++}
OPTIX_ROOT=${OPTIX_ROOT:-"$ROOT/optix-9.1"}
NVCC=("$CUDA_HOME/bin/nvcc" -ccbin "$CXX" -std=c++17 -O3 -arch="${CUDA_ARCH:-sm_86}" -I"$OPTIX_ROOT/include")
mkdir -p "$ROOT/export"
cd "$ROOT/export"
"${NVCC[@]}" --ptx "$SRC/visibility.cu" -o visibility.ptx
"${NVCC[@]}" --fmad=false -c "$SRC/solver.cu" -o solver.o
"$CXX" -std=c++17 -O3 -ffp-contract=off -fopenmp -DHV_OPTIX -I"$CUDA_HOME/include" -I"$OPTIX_ROOT/include" \
  "$ROOT/tools/bake.cpp" "$SRC/pipeline.cpp" solver.o -L"$CUDA_HOME/lib64" -Wl,-rpath,"$CUDA_HOME/lib64" -lcudart -ldl -o bake-rtx
