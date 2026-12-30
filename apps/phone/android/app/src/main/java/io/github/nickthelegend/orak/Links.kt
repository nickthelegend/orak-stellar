// What a link or a scanned code stands for. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import java.net.URI
import java.net.URISyntaxException

sealed interface Link {
    /** A laptop's code: this phone may answer it. */
    class Laptop(val code: String) : Link
    /** A friend asks for help with their Orak (Lock, or Bring back): one of our site's own pages, which does the talking to the contract. The
     *  app has no screen for it yet; it opens the page. A screen of its own goes here and in MainActivity.follow(). */
    class Friend(val url: String) : Link

    companion object {
        const val SITE = "orak-stellar.vercel.app"
        fun of(text: String): Link? {
            val u = try { URI(text.trim()) } catch (_: URISyntaxException) { return null }
            if (u.scheme != "https" || u.host != SITE || u.port != -1 || u.userInfo != null || u.query != null) return null
            val end = u.rawFragment ?: ""
            return when {
                u.path == "/ring" && RingPass.isCode(end) -> Laptop(end)
                u.path == "/friend" || u.path.startsWith("/friend/") -> Friend("https://$SITE${u.rawPath}${if (end.isEmpty()) "" else "#$end"}")
                else -> null
            }
        }
    }
}
