// A tap may get here before the page, the laptop's request or the phone's unlock.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

class PickUp {
    enum class Next { WAIT, UNLOCK, OPEN, GONE }

    var pending: String? = null
        private set
    var seen: String? = null
        private set
    var picked: String? = null
        private set
    private var unlocking = false

    fun press(id: String) {
        if (pending == id || picked == id) return
        pending = id
        unlocking = false
    }

    fun restore(id: String) {
        if (pending == null) press(id)
        unlocking = false // Android's prompt belonged to the old window
    }
    fun cancel(id: String) { if (pending == id) pending = null }
    fun opened(id: String) { if (picked == id) cancel(id) }
    fun fold(id: String) {
        if (picked != id) return
        cancel(id)
        picked = null
    }

    fun changed(id: String?) {
        if (seen != id) { seen = null; picked = null }
    }

    fun next(id: String?, restoring: Boolean, ready: Boolean, locked: Boolean): Next {
        changed(id)
        val want = pending ?: return Next.WAIT
        if (!ready || (id == null && restoring)) return Next.WAIT
        if (want != id) {
            pending = null
            return Next.GONE
        }
        if (locked) {
            if (unlocking) return Next.WAIT
            unlocking = true
            return Next.UNLOCK
        }
        if (picked == id) return Next.WAIT // the lid is on its way up
        seen = id
        picked = id
        return Next.OPEN
    }
}

/** A press counts only from down to up on the same open request. */
class SignKey {
    private var open: String? = null
    private var down: String? = null
    private var early: String? = null

    fun lid(id: String?): Boolean {
        if (id == open) return false
        val held = down != null
        down = null
        open = id
        return held
    }
    fun hold(id: String, yes: Boolean): Boolean {
        if (!yes && early == id) early = null
        if (yes && open == null) early = id
        if (id != open || early == id || (down != null) == yes) return false
        down = if (yes) id else null
        return true
    }
    fun take(id: String) = down == id && hold(id, false)
}
