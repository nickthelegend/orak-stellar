/* Did older firmware leave a wallet in the settings memory (NVS)? This reads the flash itself, before NVS is started, because NVS
 * doesn't say when it can't read something: it clears it. (ESP-IDF 5.5, components/nvs_flash/src)
 *   - A page whose header is damaged counts as free. If it is the only one in use, nvs_flash_init() erases it right then.
 *   - A blob whose checksum is wrong is erased by reading it, and the answer is "not found".
 *   - Arduino's start erases the whole partition when nvs_flash_init() finds no free page, or a newer format.
 * So "not found" from NVS can mean that there was a wallet a moment ago.
 * Plain C with the flash behind a port, for the test. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
  bool (*read)(uint32_t at, void *to, size_t n);
  bool (*write)(uint32_t at, const void *from, size_t n); /* only turns 1s into 0s, as flash does */
  uint32_t size; /* of the whole partition */
} st_port;

enum { ST_NONE /* every page is in order, and it isn't there */, ST_THERE /* it is, whole and with the right checksum */,
       ST_UNSURE /* something can't be read, so nobody knows */ };
/* The blob `name` of the namespace `space`. Changes nothing. */
int st_look(const st_port *port, const char *space, const char *name);
/* NVS only marks a removed blob as erased and leaves its bytes in the flash until it needs the page. This overwrites them with
 * zeros, today's and every older copy's, and with them everything else that NVS has thrown away: a power cut can have damaged the name of
 * an old copy. What NVS can still read stays as it is, because another edition's wallet may live there. false: it couldn't. */
bool st_clear(const st_port *port, const char *space, const char *name);
#ifdef __cplusplus
}
#endif
