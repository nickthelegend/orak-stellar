package io.github.nickthelegend.orak

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LinesTest {
    private fun goesIn(l: String) = Lines.letIn(l)?.first

    @Test fun `six requests go in, written out anew`() {
        for (t in listOf("hello", "keys", "screen", "again", "new_keys")) assertEquals(Lines.write("t" to t), goesIn("""{"t":"$t","words":"w1 w2","x":1}"""))
        assertEquals(
            Lines.write("t" to "sign", "id" to "r1", "preimage" to "AAAA", "claim_to" to "GA", "claim_amount" to "1", "claim_label" to "Alice", "claim_asset" to "XLM", "claim_day" to "2"),
            goesIn(Lines.sign("""{"t":"sign","extra":"no","claim_day":"2","id":"r1","preimage":"AAAA","claim_to":"GA","claim_amount":"1","claim_label":"Alice","claim_asset":"XLM"}""")),
        )
    }
    @Test fun `nothing else does, whatever it is dressed as`() {
        for (l in listOf(
            "", "x", "[]", "null", """{"t":1}""", """{"t":"touch","x":212,"y":437,"ms":1500}""", """{"t":"restore","words":"w1"}""", """{"t":"lock"}""", """{"t":"toString"}""",
            """{"t":"__proto__"}""", """{"t":"sign","id":5,"preimage":"AA"}""", """{"t":"sign","id":null}""", """{t:"hello"}""", """{'t':'hello'}""", """{"t":"hello"} x""", """{"t":"hello",}""",
            """{"t":"hello","x":{}}""", """{"t":"hello","x":01}""", """{"t":"hel\lo"}""", """{"t":"hello","crc":"00000000"}""", """{"t"="hello"}""", """{"t":"hello";"x":1}""",
        )) assertNull(l, goesIn(l))
    }
    @Test fun `of two answers to what it is, the last counts, and only that goes in`() {
        assertEquals(Lines.write("t" to "hello"), goesIn("""{"t":"touch","t":"hello"}"""))
        assertNull(goesIn("""{"t":"hello","t":"touch"}"""))
    }
    @Test fun `text keeps its letters, and can't end the line it is in`() {
        val name = "Zoë \"x\" \\ \n 日本 😀"
        assertEquals(name, Lines.read(Lines.write("t" to "x", "name" to name))!!.getString("name"))
        assertEquals(1, Lines.write("name" to name).lines().size)
    }
    @Test fun `the checksum is the one laptops write`() {
        assertEquals("""{"t":"hello","crc":"${Lines.crc("""{"t":"hello"""")}"}""", Lines.sign("""{"t":"hello"}"""))
    }
}
