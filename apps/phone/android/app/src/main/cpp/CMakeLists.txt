# The Orak's core for Android: the firmware's own C and C++ files, from where they lie in this repository. Nothing is copied.
# mldsa-native comes from firmware/tools/sync-mldsa.sh, as for the board and the web build. Copyright (c) 2026 Nivesh Gajengi. MIT License.
cmake_minimum_required(VERSION 3.22)
project(orak C CXX)
get_filename_component(REPO "${CMAKE_CURRENT_SOURCE_DIR}/../../../../../../.." ABSOLUTE)
set(FW "${REPO}/firmware/orak_stellar")
if(NOT EXISTS "${FW}/vendor/mldsa/mldsa_native.c")
  message(FATAL_ERROR "Setup required: firmware/tools/sync-mldsa.sh (it needs the submodule third_party/mldsa-native)")
endif()
add_library(orak SHARED jni.c phone.c
  ${FW}/src/app/words_in.c ${FW}/src/app/pin.c ${FW}/src/core/vault.c ${FW}/src/core/stellar.c ${FW}/src/core/keys.c
  ${FW}/src/core/bip39.c ${FW}/src/core/hash.c ${FW}/mldsa_unit.c ${FW}/src/core/ed.cpp
  ${FW}/src/ed25519/Ed25519.cpp ${FW}/src/ed25519/Curve25519.cpp ${FW}/src/ed25519/BigNumberUtil.cpp
  ${FW}/src/ed25519/SHA512.cpp ${FW}/src/ed25519/Hash.cpp ${FW}/src/ed25519/Crypto.cpp)
target_include_directories(orak PRIVATE ${FW}/src/app)
target_compile_definitions(orak PRIVATE ORAK_MLDSA_LEVEL=65 OA_FALCON=0)
target_compile_options(orak PRIVATE -O2 -Wall -Wno-unused-function -fvisibility=hidden -fstack-protector-strong
  "-ffile-prefix-map=${REPO}=." $<$<COMPILE_LANGUAGE:C>:-std=gnu11> $<$<COMPILE_LANGUAGE:CXX>:-std=c++11 -fno-exceptions -fno-rtti>)
if(ANDROID)
  target_link_options(orak PRIVATE -Wl,-z,max-page-size=16384 -Wl,--gc-sections -Wl,--exclude-libs,ALL)
else() # the unit tests run the same library on this computer
  find_package(JNI REQUIRED)
  target_include_directories(orak PRIVATE ${JNI_INCLUDE_DIRS})
endif()
