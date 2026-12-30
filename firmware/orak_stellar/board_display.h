// The HW-951 panel and touch for Orak Stellar: the ST7796 320x480 SPI panel and the XPT2046 resistive touch on its bus,
// through LovyanGFX. Copied from Orak Solana's board.h (same author, MIT), the keypad is in board_keypad.h; pins measured on the
// HW-951 by Orak's bring-up (Nov 25 2026). Not compiled into the QEMU build (ORAK_QEMU), which draws to QEMU's
// virtual RGB panel instead. Copyright (c) 2026 Nivesh Gajengi. MIT License.
#pragma once
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include <algorithm>
#include <string.h>

#define PIN_TFT_SCLK 14
#define PIN_TFT_MOSI 13
#define PIN_TFT_MISO 12
#define PIN_TFT_DC 2
#define PIN_TFT_CS 15
#define PIN_TFT_BL 27
#define PIN_TOUCH_CS 33
#define GORAK_TOUCH 1
#define GORAK_TOUCH_DEBUG 0
#define ORAK_ROTATION 2 /* the panel sits upside down in the flip phone; the touch turns with it, and its saved calibration stays right */

#if GORAK_TOUCH == 1
// The XPT2046 driver with a gentler idea of "pressed" (the same as Orak's, measured on the HW-951 on Nov 25 2026).
// LovyanGFX's own needs a pressure figure over a threshold, and on this panel a light tap stays under it (its "size"
// read 0..12 for real taps), so light taps were lost: 9 got through out of many. Here a touch counts when the
// position readings are on the scale and agree with each other: of the 7 sample sets, at least 4 X and 4 Y in
// 129..3968, spread (second-highest minus second-lowest) at most 300, and the middle Z1 at least 4. With nothing
// touching, X reads 4095 and Z1 reads 0, so nothing fake gets through. 19 of 20 light taps went through.
struct TouchXPT2046Light : public lgfx::Touch_XPT2046 {
  uint_fast8_t getTouchRaw(lgfx::touch_point_t *tp, uint_fast8_t count) override {
    if (!_inited || count == 0) return 0;
    tp->size = 0;
    uint8_t data[57];
    memset(data, 0, 8);
    data[0] = 0x91;   // Y
    data[2] = 0xB1;   // Z1
    data[4] = 0xD1;   // X
    data[6] = 0xC1;   // Z2
    data[56] = 0x80;  // power down at the end
    memcpy(&data[8], data, 8);
    memcpy(&data[16], data, 16);
    memcpy(&data[32], data, 24);
    lgfx::spi::beginTransaction(_cfg.spi_host, _cfg.freq, 0);
    if (_cfg.pin_cs > -1) lgfx::gpio_lo(_cfg.pin_cs);
    lgfx::spi::readBytes(_cfg.spi_host, data, 57);
    if (_cfg.pin_cs > -1) lgfx::gpio_hi(_cfg.pin_cs);
    lgfx::spi::endTransaction(_cfg.spi_host);
    int xt[7], yt[7], zt[7], ix = 0, iy = 0, iz = 0;
    for (int j = 0; j < 7; ++j) {
      const uint8_t *d = &data[j * 8];
      int x = (d[5] << 8 | d[6]) >> 3, y = (d[1] << 8 | d[2]) >> 3, z1 = (d[3] << 8 | d[4]) >> 3;
      if (x > 128 && x <= 3968) xt[ix++] = x;
      if (y > 128 && y <= 3968) yt[iy++] = y;
      zt[iz++] = z1;
    }
    std::sort(xt, xt + ix);
    std::sort(yt, yt + iy);
    std::sort(zt, zt + iz);
    int sx = ix >= 3 ? xt[ix - 2] - xt[1] : -1, sy = iy >= 3 ? yt[iy - 2] - yt[1] : -1, z = zt[iz >> 1];
    const char *why = ix < 4 || iy < 4 ? "few" : sx > 300 || sy > 300 ? "spread" : z < 4 ? "z1" : nullptr;
    if (why) {
      static uint32_t last_log = 0;
      if (GORAK_TOUCH_DEBUG && (ix || z) && millis() - last_log > 25) {  // something is touching: say why it was dropped
        last_log = millis();
        Serial.printf("[gorak] touch-drop %s ix=%d iy=%d sx=%d sy=%d z1=%d\n", why, ix, iy, sx, sy, z);
      }
      return 0;
    }
    tp->x = xt[ix >> 1];
    tp->y = yt[iy >> 1];
    tp->size = 1 + (zt[iz >> 1] >> 6);
    return 1;
  }
};
#endif

class GorakDisplay : public lgfx::LGFX_Device {
  lgfx::Panel_ST7796 panel_;
  lgfx::Bus_SPI bus_;
  lgfx::Light_PWM light_;
#if GORAK_TOUCH == 1
  TouchXPT2046Light touch_;
#elif GORAK_TOUCH == 2
  lgfx::Touch_GT911 touch_;
#endif

 public:
  GorakDisplay() {
    {
      auto c = bus_.config();
      c.spi_host = SPI2_HOST;
      c.spi_mode = 0;
      c.freq_write = 40000000;
      c.freq_read = 16000000;
      c.pin_sclk = PIN_TFT_SCLK;
      c.pin_mosi = PIN_TFT_MOSI;
      c.pin_miso = PIN_TFT_MISO;
      c.pin_dc = PIN_TFT_DC;
      bus_.config(c);
      panel_.setBus(&bus_);
    }
    {
      auto c = panel_.config();
      c.pin_cs = PIN_TFT_CS;
      c.pin_rst = -1;
      c.pin_busy = -1;
      c.panel_width = 320;
      c.panel_height = 480;
      c.readable = true;
      c.bus_shared = GORAK_TOUCH == 1;  // the XPT2046 shares the panel's SPI bus
      panel_.config(c);
    }
    {
      auto c = light_.config();
      c.pin_bl = PIN_TFT_BL;
      c.freq = 44100;
      c.pwm_channel = 7;
      light_.config(c);
      panel_.setLight(&light_);
    }
#if GORAK_TOUCH == 1
    {
      auto c = touch_.config();
      c.x_min = 510; c.x_max = 3630; c.y_min = 270; c.y_max = 3820;  // fitted to corner taps on the HW-951; the calibration at first boot refines it
      c.pin_int = -1;  // not the IRQ (IO36): it only goes low on a firm press. With no touch X reads 4095 and is dropped anyway
      c.bus_shared = true;
      c.spi_host = SPI2_HOST;
      c.freq = 500000;  // slower than 1 MHz: steadier readings on a light press
      c.pin_sclk = PIN_TFT_SCLK;
      c.pin_mosi = PIN_TFT_MOSI;
      c.pin_miso = PIN_TFT_MISO;
      c.pin_cs = PIN_TOUCH_CS;
      touch_.config(c);
      panel_.setTouch(&touch_);
    }
#elif GORAK_TOUCH == 2
    {
      auto c = touch_.config();
      c.x_min = 0; c.x_max = 319; c.y_min = 0; c.y_max = 479;
      c.pin_int = PIN_TOUCH_INT;
      c.pin_rst = PIN_TOUCH_RST;
      c.i2c_port = 1;
      c.pin_sda = PIN_TOUCH_SDA;
      c.pin_scl = PIN_TOUCH_SCL;
      c.freq = 400000;
      c.i2c_addr = 0x5D;
      touch_.config(c);
      panel_.setTouch(&touch_);
    }
#endif
    setPanel(&panel_);
  }
};
