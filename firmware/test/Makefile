# Host build of Orak Stellar's device logic (firmware/orak_stellar/src/app + src/core + mldsa-native) for the tests.
#   make -C firmware/test            -> build/orak-host, and the keypad's and the word entry's own tests (make keypad words vault settings)
# Runs firmware/tools/sync-mldsa.sh first when vendor/mldsa is missing (needs the mldsa-native submodule). Copyright (c) 2026 Nivesh Gajengi. MIT License.
FW = ../orak_stellar
B = build
C_SRC = $(FW)/src/app/oa.c $(FW)/src/app/words_in.c $(FW)/src/app/pin.c $(FW)/src/core/vault.c $(FW)/src/core/stellar.c $(FW)/src/core/keys.c $(FW)/src/core/bip39.c $(FW)/src/core/hash.c \
        $(FW)/mldsa_unit.c host.c
CXX_SRC = $(FW)/src/core/ed.cpp $(FW)/src/ed25519/Ed25519.cpp $(FW)/src/ed25519/Curve25519.cpp \
          $(FW)/src/ed25519/BigNumberUtil.cpp $(FW)/src/ed25519/SHA512.cpp $(FW)/src/ed25519/Hash.cpp \
          $(FW)/src/ed25519/Crypto.cpp
SAN = -fsanitize=address,undefined
VAULT_SAN = -fsanitize=undefined -fno-sanitize-recover=all# ten seconds; with VAULT_SAN="$(SAN)" the same test takes over two minutes
CFLAGS = -O1 -g -Wall -Wno-unused-function $(SAN) -DORAK_MLDSA_LEVEL=65 -Dmalloc=host_malloc# host.c can run out of memory

all: $(B)/orak-host keypad words vault settings

keypad: $(B)/keypad-test
	@$(B)/keypad-test
$(B)/keypad-test: test_keypad.c $(FW)/src/app/keypad.c $(FW)/src/app/pad.c $(wildcard $(FW)/src/app/*.h)
	mkdir -p $(B)
	$(CC) -O1 -g -Wall -Wextra $(SAN) -std=gnu11 -o $@ $(filter %.c,$^)

words: $(B)/words-test
	@$(B)/words-test
$(B)/words-test: test_words_in.c $(FW)/src/app/words_in.c $(FW)/src/core/bip39.c $(FW)/src/core/hash.c $(FW)/src/app/words_in.h
	mkdir -p $(B)
	$(CC) -O1 -g -Wall -Wextra $(SAN) -std=gnu11 -o $@ $(filter %.c,$^)

vault: $(B)/vault-test
	@$(B)/vault-test
$(B)/vault-test: test_vault.c $(FW)/src/core/vault.c $(FW)/src/core/bip39.c $(FW)/src/core/hash.c $(FW)/src/core/vault.h
	mkdir -p $(B)
	$(CC) -O2 -g -Wall -Wextra $(VAULT_SAN) -std=gnu11 -o $@ test_vault.c $(FW)/src/core/bip39.c $(FW)/src/core/hash.c

settings: $(B)/settings-test
	@$(B)/settings-test
$(B)/settings-test: test_settings.c $(FW)/src/core/settings.c $(FW)/src/core/settings.h
	mkdir -p $(B)
	$(CC) -O1 -g -Wall -Wextra $(SAN) -std=gnu11 -o $@ test_settings.c

$(B)/orak-host: $(C_SRC) $(CXX_SRC) $(wildcard $(FW)/src/app/*.h $(FW)/src/core/*.h) $(FW)/orak_mldsa_config.h
	@test -f $(FW)/vendor/mldsa/mldsa_native.c || ../tools/sync-mldsa.sh
	mkdir -p $(B)/c $(B)/cxx
	cd $(B)/c && $(CC) $(CFLAGS) -std=gnu11 -c $(addprefix ../../,$(C_SRC))
	cd $(B)/cxx && $(CXX) $(CFLAGS) -std=c++11 -c $(addprefix ../../,$(CXX_SRC))
	$(CXX) $(SAN) -o $@ $(B)/c/*.o $(B)/cxx/*.o

clean:
	rm -rf $(B)
.PHONY: all keypad words vault settings clean
