#pragma once
#include "../transport.h"

struct Beam { V p,d; float limit; };
struct Params { unsigned long long gas; const Beam* beams; Hit* hits; int shadow; };
void initTrace(const Beam* beams,Hit* out,const V* verts,int vcount);
void shoot(int count,bool shadows);
void closeTrace();
