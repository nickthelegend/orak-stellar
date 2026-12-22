// The phone's 3x4 keypad on the HW-951: a PCF8574 (or PCF8574A) I2C expander on the CN1 plug, SDA IO21, SCL IO22, 3V3.
// From Orak Solana's board.h (same author, MIT), where Keypad setup learned this phone's own keypad on Nov 25 2026: the
// expander answers at 0x20, rows on P1 P6 P5 P3, columns on P2 P0 P4. What the readings mean is src/app/keypad.c.
// Not compiled into the QEMU build. Copyright (c) 2026 Nivesh Gajengi. MIT License.
#pragma once
#include <Wire.h>
extern "C" {
#include "src/app/keypad.h"
}
#define PIN_KP_SDA 21
#define PIN_KP_SCL 22
#define KP_I2C_HZ 100000

class Keypad {
  uint8_t addr_ = 0;
  // one step: pin a low, the rest released (quasi-bidirectional: a written 1 is a weak pull-up), read back
  static int driveLowRead(void *ud, int a) {
    uint8_t addr = *(uint8_t *)ud;
    Wire.beginTransmission(addr);
    Wire.write((uint8_t)~(1u << a));
    if (Wire.endTransmission() != 0) return -1;
    if (Wire.requestFrom(addr, (uint8_t)1) != 1) return -1;
    return Wire.read();
  }

 public:
  /** The expander's I2C address, or 0: nothing answered, touch only, and the two pins go back to plain inputs. */
  uint8_t begin() {
    Wire.begin(PIN_KP_SDA, PIN_KP_SCL, KP_I2C_HZ);
    Wire.setTimeOut(20);
    for (uint8_t a : {0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x38, 0x39, 0x3A, 0x3B, 0x3C, 0x3D, 0x3E, 0x3F}) {
      Wire.beginTransmission(a);
      if (Wire.endTransmission() == 0) return addr_ = a;
    }
    Wire.end();
    pinMode(PIN_KP_SDA, INPUT);
    pinMode(PIN_KP_SCL, INPUT);
    return 0;
  }
  bool there() const { return addr_ != 0; }
  /** One scan (bit a*8+b: pins a and b joined), about 3.5 ms on the bus. */
  uint64_t links() {
    uint64_t l = gk_kp_scan(driveLowRead, &addr_);
    Wire.beginTransmission(addr_);
    Wire.write(0xFF);
    Wire.endTransmission();
    return l;
  }
};
