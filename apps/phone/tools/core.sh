#!/bin/zsh
# The app's C core for this computer: the unit tests run it. Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -e
here=${0:A:h:h}
sdk=${ANDROID_HOME:-$HOME/Library/Android/sdk}
cmake=$sdk/cmake/3.22.1/bin/cmake
[ -x "$cmake" ] || { echo "Setup required: cmake 3.22.1 in $sdk" >&2; exit 1 }
export JAVA_HOME=${JAVA_HOME:-$(dirname $(dirname $(readlink -f $(which java))))}
"$cmake" -S "$here/android/app/src/main/cpp" -B "$here/build/host" -G Ninja "-DCMAKE_MAKE_PROGRAM=${cmake:h}/ninja" -DCMAKE_BUILD_TYPE=Release >/dev/null
"$cmake" --build "$here/build/host"
