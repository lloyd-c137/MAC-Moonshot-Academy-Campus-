#include <Arduino.h>

#include <GxEPD2_4C.h>
#include <Fonts/FreeMonoBold24pt7b.h>
#include "GxEPD2_750c_GDEM075F53.h"

// Good Display ESP32-L: BUSY=13, RST=12, DC=14, CS=27; SPI SCK=18, MOSI=23.
GxEPD2_4C<GxEPD2_750c_GDEM075F53, 30> display(
  GxEPD2_750c_GDEM075F53(27, 14, 12, 13)
);

void setup() {
  Serial.begin(115200);
  display.init(115200);
  display.setRotation(0);
  display.setFont(&FreeMonoBold24pt7b);
  display.setTextColor(GxEPD_BLACK);

  const char* message = "Hello World";
  int16_t x1, y1;
  uint16_t width, height;
  display.getTextBounds(message, 0, 0, &x1, &y1, &width, &height);
  const int16_t x = (display.width() - width) / 2 - x1;
  const int16_t y = (display.height() - height) / 2 - y1;

  display.setFullWindow();
  display.firstPage();
  do {
    display.fillScreen(GxEPD_WHITE);
    display.setCursor(x, y);
    display.print(message);
  } while (display.nextPage());
  display.hibernate();
}

void loop() {}
