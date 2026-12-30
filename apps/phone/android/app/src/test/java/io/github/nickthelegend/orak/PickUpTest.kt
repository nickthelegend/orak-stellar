package io.github.nickthelegend.orak

import io.github.nickthelegend.orak.PickUp.Next.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PickUpTest {
    @Test fun `a tap waits for the page, the request and the lock in any order`() {
        for (order in listOf("tap", "tpa", "atp", "apt", "pta", "pat")) {
            val pick = PickUp()
            var id: String? = null
            var ready = false
            for (step in order) {
                when (step) {
                    't' -> pick.press("r1")
                    'a' -> id = "r1"
                    'p' -> ready = true
                }
                val next = pick.next(id, id == null, ready, locked = true)
                assertEquals(order, if (step == order.last()) UNLOCK else WAIT, next)
                assertNull(pick.picked)
            }
            pick.press("r1")
            assertEquals(WAIT, pick.next(id, false, true, locked = true))
            assertEquals(OPEN, pick.next(id, false, true, locked = false))
            pick.changed("r1") // the message about the same ask got here late
            pick.press("r1")
            assertEquals(WAIT, pick.next(id, false, true, locked = false))
            assertEquals("r1", pick.picked)
            assertEquals("r1", pick.pending)
            pick.opened("r1")
            assertNull(pick.pending)
            assertEquals(WAIT, pick.next(id, false, true, locked = false))
            pick.fold("r1")
            assertNull(pick.picked)
            pick.press("r1")
            assertEquals(OPEN, pick.next(id, false, true, locked = false))
        }
    }

    @Test fun `a request gone during startup or unlock never opens its replacement`() {
        for (other in listOf(null, "r2")) {
            val pick = PickUp()
            pick.press("r1")
            assertEquals(WAIT, pick.next("r1", false, false, false))
            assertEquals(UNLOCK, pick.next("r1", false, true, true))
            assertEquals(GONE, pick.next(other, false, true, false))
            assertEquals(WAIT, pick.next("r1", false, true, false))
            assertNull(pick.picked)
        }
    }

    @Test fun `the old window cannot cancel a new tap`() {
        val pick = PickUp()
        pick.press("r1")
        assertEquals(UNLOCK, pick.next("r1", false, true, true))
        pick.restore("r1")
        assertEquals(UNLOCK, pick.next("r1", false, true, true))
        pick.press("r2")
        pick.cancel("r1")
        assertEquals(OPEN, pick.next("r2", false, true, false))
    }

    @Test fun `a request can go while the lid is still opening`() {
        val pick = PickUp()
        pick.press("r1")
        assertEquals(OPEN, pick.next("r1", false, true, false))
        assertEquals(GONE, pick.next("r2", false, true, false))
        pick.opened("r1")
        assertNull(pick.picked)
    }

    @Test fun `a restored line says whether the laptop will ask again`() {
        fun door() = Door({ emptyList() }, restoring = true)
        val idle = door()
        idle.hear(Lines.write("t" to "hello"))
        assertFalse(idle.restoring)
        val busy = door()
        for (t in listOf("again", "hello", "screen")) {
            busy.hear(Lines.write("t" to t))
            assertTrue(busy.restoring)
        }
        busy.hear(Lines.write("t" to "sign", "id" to "r1"))
        assertFalse(busy.restoring)
    }

    @Test fun `a finger already down when the lid opens signs nothing`() {
        val key = SignKey()
        assertFalse(key.hold("r1", true))
        key.lid("r1")
        assertFalse(key.take("r1"))
        assertFalse(key.hold("r1", true)) // still down
        assertFalse(key.take("r1"))
        key.hold("r1", false)
        assertTrue(key.hold("r1", true))
        assertTrue(key.take("r1"))
        assertFalse(key.take("r1"))
        assertTrue(key.hold("r1", true))
        key.lid(null)
        key.lid("r1")
        assertFalse(key.take("r1"))
        assertTrue(key.hold("r1", true))
        key.lid("r2")
        assertFalse(key.take("r1"))
        assertFalse(key.take("r2"))
    }
}
