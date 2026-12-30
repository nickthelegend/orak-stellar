#!/bin/zsh
# Gradle for the app, without a daemon that stays. Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -e
here=${0:A:h:h}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export JAVA_HOME=${JAVA_HOME:-$(dirname $(dirname $(readlink -f $(which java))))}
cd "$here/android"
exec ./gradlew --no-daemon --console=plain "$@"
