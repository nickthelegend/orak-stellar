// The line protocol between a laptop and an Orak, as far as this phone needs it: a line's checksum, and the door in front of the Orak.
// The same rules as packages/sdk/src/protocol.ts and ring.ts. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import org.json.JSONObject
import java.util.zip.CRC32

object Lines {
    private val END = Regex(",\"crc\":\"([^\"]*)\"\\}$")
    fun crc(s: String) = "%08x".format(CRC32().apply { update(s.toByteArray()) }.value)
    /** Ends a JSON line with the checksum of what stands before it. */
    fun sign(json: String) = json.dropLast(1).let { "$it,\"crc\":\"${crc(it)}\"}" }

    private fun plain(s: String) = buildString {
        append('"')
        for (c in s) when {
            c == '"' || c == '\\' -> append('\\').append(c)
            c < ' ' -> append("\\u%04x".format(c.code))
            else -> append(c)
        }
        append('"')
    }
    fun write(vararg f: Pair<String, String>) = sign(f.joinToString(",", "{", "}") { (k, v) -> "${plain(k)}:${plain(v)}" })
    fun read(line: String): JSONObject? = try { Strict(line).whole() } catch (_: Exception) { null }

    private val FIELDS = mapOf(
        "hello" to emptyList(), "keys" to emptyList(), "screen" to emptyList(), "again" to emptyList(), "new_keys" to emptyList(),
        "sign" to listOf("id", "preimage", "claim_to", "claim_amount", "claim_label", "claim_asset", "claim_day"),
    )
    /** What a laptop may ask of the Orak on this phone, written out anew: six requests and their known fields, nothing else. No finger, no
     *  words, no lock. The Orak takes none of these over the wire either; this door is before it. null: not let in. */
    fun letIn(line: String): Pair<String, Map<String, String>>? {
        val m = read(line) ?: return null
        val t = m.opt("t") as? String ?: return null
        val out = linkedMapOf("t" to t)
        for (f in FIELDS[t] ?: return null) if (m.has(f)) out[f] = m.opt(f) as? String ?: return null
        return write(*out.toList().toTypedArray()) to out
    }

    /** One flat JSON object, read as strictly as a browser does: org.json would take half of what isn't JSON, and what one side reads and the
     *  other doesn't is where tricks live. Of a name that comes twice the last one counts, as in JavaScript. */
    private class Strict(val s: String) {
        var i = 0
        fun no(): Nothing = throw IllegalArgumentException("not JSON")
        fun skip() { while (i < s.length && s[i] in " \t\r\n") i++ }
        fun eat(c: Char) { skip(); if (s.getOrNull(i) != c) no(); i++ }
        fun peek(): Char { skip(); return s.getOrNull(i) ?: no() }
        fun str(): String {
            eat('"')
            val b = StringBuilder()
            while (true) {
                val c = s.getOrNull(i++) ?: no()
                when {
                    c == '"' -> return b.toString()
                    c < ' ' -> no()
                    c != '\\' -> b.append(c)
                    else -> when (val e = s.getOrNull(i++) ?: no()) {
                        '"', '\\', '/' -> b.append(e)
                        'b' -> b.append('\b'); 'f' -> b.append('\u000c'); 'n' -> b.append('\n'); 'r' -> b.append('\r'); 't' -> b.append('\t')
                        'u' -> { val h = s.drop(i).take(4); if (!h.matches(Regex("[0-9a-fA-F]{4}"))) no(); b.append(h.toInt(16).toChar()); i += 4 }
                        else -> no()
                    }
                }
            }
        }
        fun value(): Any {
            val c = peek()
            if (c == '"') return str()
            val v = Regex("true|false|null|-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][-+]?[0-9]+)?").matchAt(s, i)?.value ?: no() // lists and objects: no request has one
            i += v.length
            return when (v) { "true" -> true; "false" -> false; "null" -> JSONObject.NULL; else -> v.toDouble() }
        }
        fun whole(): JSONObject {
            val end = END.find(s)
            if (end != null && crc(s.substring(0, end.range.first)) != end.groupValues[1]) no()
            val o = JSONObject()
            eat('{')
            if (peek() == '}') i++ else while (true) {
                if (peek() != '"') no()
                val k = str(); eat(':'); o.put(k, value())
                if (peek() == ',') { i++; continue }
                eat('}'); break
            }
            skip()
            if (i != s.length) no()
            o.remove("crc")
            return o
        }
    }
}
