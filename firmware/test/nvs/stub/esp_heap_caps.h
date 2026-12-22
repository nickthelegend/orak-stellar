#pragma once
#include <stdlib.h>
#define MALLOC_CAP_DEFAULT 0
#define heap_caps_malloc(n,c) malloc(n)
#define heap_caps_free free
