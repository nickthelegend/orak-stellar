#pragma once
#include "esp_err.h"
typedef struct { uint32_t address, size, erase_size; char label[17]; bool encrypted, readonly; } esp_partition_t;
