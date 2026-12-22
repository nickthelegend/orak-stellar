/* The little that ESP-IDF's NVS needs to compile on a computer. */
#pragma once
#include <stdint.h>
#include <stddef.h>
typedef int esp_err_t;
#define ESP_OK 0
#define ESP_FAIL -1
#define ESP_ERR_NO_MEM 0x101
#define ESP_ERR_INVALID_ARG 0x102
#define ESP_ERR_INVALID_STATE 0x103
#define ESP_ERR_NOT_FOUND 0x105
#define ESP_ERR_NOT_ALLOWED 0x10D
#define ESP_ERR_FLASH_OP_FAIL 0x6001
#define ESP_ERROR_CHECK(x) (void)(x)
