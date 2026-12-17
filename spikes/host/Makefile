# Orak Stellar day-1 gate: host vectors.  make  ->  spikes/vectors/ml-dsa-{44,65}/
# Relative paths on purpose: the repo path has a space, which make cannot take.
# Uses the device's config (firmware-spike/mldsa_spike/orak_mldsa_config.h).
ROOT    := ../..
MLDSA   := $(ROOT)/third_party/mldsa-native/mldsa
CFGDIR  := $(ROOT)/firmware-spike/mldsa_spike
VEC     := $(ROOT)/spikes/vectors
BUILD   := build
CC      ?= cc
CFLAGS  := -std=c99 -O2 -Wall -Wextra -Werror -Wno-unused-function \
           -DMLD_CONFIG_FILE='"orak_mldsa_config.h"' -I$(CFGDIR) -I$(MLDSA)

.PHONY: all clean
all: $(BUILD)/gen65 $(BUILD)/gen44
	mkdir -p $(VEC)/ml-dsa-65 $(VEC)/ml-dsa-44
	$(BUILD)/gen65 $(VEC)/ml-dsa-65
	$(BUILD)/gen44 $(VEC)/ml-dsa-44
	cd $(VEC) && shasum -a 256 ml-dsa-*/*.bin > SHA256SUMS

$(BUILD)/gen%: gen_vectors.c $(CFGDIR)/orak_mldsa_config.h
	mkdir -p $(BUILD)
	$(CC) $(CFLAGS) -DORAK_MLDSA_LEVEL=$* -o $@ gen_vectors.c $(MLDSA)/mldsa_native.c

clean:
	rm -rf $(BUILD)
