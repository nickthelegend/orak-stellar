// The camera, looking for a laptop's code. The picture never leaves this page. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.annotation.SuppressLint
import android.graphics.Canvas
import android.graphics.Paint
import android.view.Gravity
import android.view.View
import androidx.activity.ComponentActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors

/** The text of a QR code in one picture's brightness, or null. */
fun readCode(y: ByteArray, stride: Int, w: Int, h: Int): String? {
    val eye = QRCodeReader()
    val hints = mapOf(DecodeHintType.TRY_HARDER to true)
    val light = PlanarYUVLuminanceSource(y, stride, h, 0, 0, w, h, false)
    for (l in listOf(light, light.invert())) try { return eye.decode(BinaryBitmap(HybridBinarizer(l)), hints).text } catch (_: ReaderException) { eye.reset() }
    return null
}

@SuppressLint("ViewConstructor")
class ScanPage(at: ComponentActivity, private val found: (String) -> Boolean, paste: () -> Unit) : Page(at, false) {
    private val view = PreviewView(at).apply { scaleType = PreviewView.ScaleType.FILL_CENTER; implementationMode = PreviewView.ImplementationMode.COMPATIBLE }
    private val eyes = Executors.newSingleThreadExecutor()
    private var camera: ProcessCameraProvider? = null
    private var over = false
    private val note = at.text("orak-stellar.vercel.app shows it.", 17f, Look.TEXT)
    private var last: String? = null

    init {
        clipToPadding = false // the picture goes to the edges of the glass
        addView(view, 0, LayoutParams(-1, -1))
        addView(object : View(at) {
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = dp(4).toFloat(); color = Look.COPPER_HI; strokeCap = Paint.Cap.ROUND }
            val dark = Paint().apply { shader = null }
            override fun onDraw(c: Canvas) {
                val w = width.toFloat()
                val h = height.toFloat()
                dark.shader = android.graphics.LinearGradient(0f, 0f, 0f, h, intArrayOf(0xf00a1c17.toInt(), 0xd00a1c17.toInt(), 0x000a1c17, 0x000a1c17, 0xe60a1c17.toInt()), floatArrayOf(0f, 0.2f, 0.34f, 0.6f, 1f), android.graphics.Shader.TileMode.CLAMP)
                c.drawRect(0f, 0f, w, h, dark)
                val s = minOf(w * 0.7f, h * 0.42f)
                val x = (w - s) / 2
                val y = (h - s) / 2
                val a = s * 0.16f
                val r = dp(20).toFloat()
                for ((sx, sy) in listOf(0 to 0, 1 to 0, 1 to 1, 0 to 1)) {
                    c.save()
                    c.translate(x + sx * s, y + sy * s)
                    c.scale(if (sx == 0) 1f else -1f, if (sy == 0) 1f else -1f)
                    c.drawPath(android.graphics.Path().apply { moveTo(0f, a + r); lineTo(0f, r); quadTo(0f, 0f, r, 0f); lineTo(a + r, 0f) }, p)
                    c.restore()
                }
            }
        }, 1, LayoutParams(-1, -1))
        upper.put(at.title("Scan the code on your laptop.", 32f))
        upper.put(note, 10)
        foot.put(at.button("Paste the link", false, paste), 22)
        foot.gravity = Gravity.BOTTOM
        begin()
    }
    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        super.onLayout(changed, l, t, r, b)
        for (i in 0..1) getChildAt(i).layout(0, 0, r - l, b - t) // under the bars too
    }
    override fun onMeasure(w: Int, h: Int) {
        super.onMeasure(w, h)
        for (i in 0..1) getChildAt(i).measure(MeasureSpec.makeMeasureSpec(measuredWidth, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(measuredHeight, MeasureSpec.EXACTLY))
    }

    private fun begin() {
        val coming = ProcessCameraProvider.getInstance(at)
        coming.addListener({
            if (over) return@addListener
            try {
                val look = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build().apply { setAnalyzer(eyes, ::see) }
                camera = coming.get().apply {
                    unbindAll()
                    val which = if (hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
                    bindToLifecycle(at, which, Preview.Builder().build().apply { surfaceProvider = view.surfaceProvider }, look)
                }
            } catch (_: ExecutionException) { none() } catch (_: IllegalArgumentException) { none() } catch (_: IllegalStateException) { none() }
        }, at.mainExecutor)
    }
    private fun none() = tell("The camera doesn’t start.")
    fun tell(s: String) {
        note.text = s
        note.setTextColor(Look.BAD)
        note.say(s)
    }
    private fun see(x: ImageProxy) = x.use {
        val p = x.planes[0]
        val b = ByteArray(p.buffer.remaining()).also(p.buffer::get)
        // the last row may be shorter than the others
        val all = if (b.size < p.rowStride * x.height) b.copyOf(p.rowStride * x.height) else b
        val text = readCode(all, p.rowStride, x.width, x.height) ?: return@use
        post { if (!over && text != last) { last = text; if (!found(text)) tell("That is another kind of code.") } }
        Unit
    }
    override fun leaves() {
        over = true
        camera?.unbindAll()
        eyes.shutdown()
    }
}
