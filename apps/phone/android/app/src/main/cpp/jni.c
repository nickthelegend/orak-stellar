/* phone.h for Core.kt. Lines go both ways as bytes, because Java's own idea of UTF-8 isn't everybody's. Secrets are copied to the
 * stack and wiped there; the arrays they came in are Kotlin's to wipe. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "phone.h"
#include <jni.h>
#include <stdlib.h>
#include <string.h>

#define FN(type, name) JNIEXPORT type JNICALL Java_io_github_nickthelegend_orak_Core_##name

static jbyteArray bytes(JNIEnv *e, const void *p, size_t n) {
  jbyteArray a = (*e)->NewByteArray(e, (jsize)n);
  if (a) (*e)->SetByteArrayRegion(e, a, 0, (jsize)n, (const jbyte *)p);
  return a;
}
static jbyteArray said(JNIEnv *e) {
  size_t n;
  const char *s = op_said(&n);
  return bytes(e, s, n);
}
/* exactly n bytes, or nothing */
static bool take(JNIEnv *e, jbyteArray a, void *to, size_t n) {
  if (!a || (size_t)(*e)->GetArrayLength(e, a) != n) return false;
  (*e)->GetByteArrayRegion(e, a, 0, (jsize)n, (jbyte *)to);
  return !(*e)->ExceptionCheck(e);
}
/* a text of less than cap bytes, ended with 0 */
static bool text(JNIEnv *e, jbyteArray a, char *to, size_t cap) {
  size_t n = a ? (size_t)(*e)->GetArrayLength(e, a) : cap;
  if (n >= cap || !take(e, a, to, n)) return false;
  to[n] = 0;
  return strlen(to) == n;
}

FN(jbyteArray, start)(JNIEnv *e, jobject o) { return (void)o, op_start(), said(e); }
FN(jbyteArray, know)(JNIEnv *e, jobject o, jbyteArray ed, jbyteArray pq) {
  (void)o;
  uint8_t a[OP_ED], b[OP_PQ];
  if (take(e, ed, a, sizeof a) && take(e, pq, b, sizeof b)) op_know(a, b);
  return said(e);
}
FN(jbyteArray, forget)(JNIEnv *e, jobject o) { return (void)o, op_forget(), said(e); }
FN(jbyteArray, line)(JNIEnv *e, jobject o, jbyteArray line) {
  (void)o;
  static char l[8192];
  if (text(e, line, l, sizeof l)) op_line(l);
  return said(e);
}
FN(jbyteArray, holding)(JNIEnv *e, jobject o, jboolean on) { return (void)o, op_holding(on), said(e); }
FN(jbyteArray, sign)(JNIEnv *e, jobject o, jbyteArray id, jbyteArray ent, jintArray rc) {
  (void)o;
  char i[48];
  uint8_t s[OP_ENT];
  jint r = OP_NOT_THIS;
  if (text(e, id, i, sizeof i) && take(e, ent, s, sizeof s)) r = op_sign(i, s);
  op_wipe(s, sizeof s);
  (*e)->SetIntArrayRegion(e, rc, 0, 1, &r);
  return said(e);
}
FN(jbyteArray, reject)(JNIEnv *e, jobject o, jbyteArray id) {
  (void)o;
  char i[48];
  if (text(e, id, i, sizeof i)) op_reject(i);
  return said(e);
}
FN(jbyteArray, dismiss)(JNIEnv *e, jobject o) { return (void)o, op_dismiss(), said(e); }
FN(jint, screen)(JNIEnv *e, jobject o) { return (void)e, (void)o, op_screen(); }
FN(jbyteArray, ask)(JNIEnv *e, jobject o) {
  (void)o;
  size_t n;
  const char *s = op_ask(&n);
  return bytes(e, s, n);
}
FN(jboolean, publicOf)(JNIEnv *e, jobject o, jbyteArray ent, jbyteArray ed, jbyteArray pq) {
  (void)o;
  uint8_t s[OP_ENT], a[OP_ED], b[OP_PQ];
  bool ok = take(e, ent, s, sizeof s) && op_public_of(s, a, b);
  op_wipe(s, sizeof s);
  if (!ok || (*e)->GetArrayLength(e, ed) != OP_ED || (*e)->GetArrayLength(e, pq) != OP_PQ) return JNI_FALSE;
  (*e)->SetByteArrayRegion(e, ed, 0, OP_ED, (jbyte *)a);
  (*e)->SetByteArrayRegion(e, pq, 0, OP_PQ, (jbyte *)b);
  return JNI_TRUE;
}
FN(jboolean, wordsOf)(JNIEnv *e, jobject o, jbyteArray ent, jshortArray words) {
  (void)o;
  uint8_t s[OP_ENT];
  uint16_t w[OP_WORDS];
  bool ok = take(e, ent, s, sizeof s) && (*e)->GetArrayLength(e, words) == OP_WORDS;
  if (ok) op_words_of(s, w), (*e)->SetShortArrayRegion(e, words, 0, OP_WORDS, (jshort *)w);
  op_wipe(s, sizeof s);
  op_wipe(w, sizeof w);
  return ok;
}
FN(jboolean, entropyOf)(JNIEnv *e, jobject o, jshortArray words, jbyteArray ent) {
  (void)o;
  uint8_t s[OP_ENT];
  uint16_t w[OP_WORDS];
  if ((*e)->GetArrayLength(e, words) != OP_WORDS || (*e)->GetArrayLength(e, ent) != OP_ENT) return JNI_FALSE;
  (*e)->GetShortArrayRegion(e, words, 0, OP_WORDS, (jshort *)w);
  bool ok = op_entropy_of(w, s);
  if (ok) (*e)->SetByteArrayRegion(e, ent, 0, OP_ENT, (jbyte *)s);
  op_wipe(s, sizeof s);
  op_wipe(w, sizeof w);
  return ok;
}
/* the whole list, a word a line: which of them is somebody's stays out of it */
FN(jbyteArray, wordList)(JNIEnv *e, jobject o) {
  (void)o;
  char *all = (char *)malloc(2048 * 9 + 1);
  size_t n = 0;
  if (!all) return NULL;
  for (int i = 0; i < 2048; i++) n += strlen(strcat(strcpy(all + n, op_word(i)), "\n"));
  jbyteArray a = bytes(e, all, n);
  free(all);
  return a;
}
