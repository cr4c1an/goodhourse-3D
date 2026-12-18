#pragma once
#include <vector>
#include "../transport.h"

extern std::vector<Tri> triangles;
extern std::vector<Shape> shapes;
extern std::vector<Node> nodes;
extern std::vector<Sample> samples;
extern std::vector<int> grid;
extern std::vector<float> ao;
extern std::vector<Light> lights;
extern std::vector<Direction> directions;
extern int width;
std::vector<V> fibonacci(int n);
std::vector<Irradiance> solveGpu(const std::vector<int>& budget,const V* solar);
