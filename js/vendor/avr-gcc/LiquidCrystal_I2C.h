/* LiquidCrystal_I2C.h: a character display (HD44780) behind an I2C port expander (PCF8574).
   Part of Circuit Lab. Copyright (c) 2026 Nemes Dániel, MIT License.

   Written for Circuit Lab from the two chips' datasheets. Its class and functions have the names sketches
   for these displays use, so they work with it as they are; none of the code comes from another library.

   How the usual adapter is wired: expander pins P0 to P7 are the display's RS, RW, E, the backlight and
   D4 to D7. So every byte goes out in halves, each taken by the display when E falls. */
#ifndef LiquidCrystal_I2C_h
#define LiquidCrystal_I2C_h

#include <Arduino.h>
#include <Print.h>
#include <Wire.h>

#define LCD_5x8DOTS 0x00
#define LCD_5x10DOTS 0x04
#define LCD_NOBACKLIGHT 0x00
#define LCD_BACKLIGHT 0x08

class LiquidCrystal_I2C : public Print {
public:
  LiquidCrystal_I2C(uint8_t address, uint8_t columns, uint8_t lines)
      : bus(address), width(columns), height(lines), tall(LCD_5x8DOTS), light(0), shown(SHOW_ON), typing(TYPE_FORWARD) {}

  void init() { start(); }
  void begin() { start(); }
  void begin(uint8_t columns, uint8_t lines, uint8_t dots = LCD_5x8DOTS) {
    width = columns; height = lines; tall = dots;
    start();
  }

  // The whole display
  void clear() { command(CLEAR); delay(2); }
  void home() { command(HOME); delay(2); }
  void setCursor(uint8_t column, uint8_t line) {
    if (height && line >= height) line = height - 1;
    // lines 3 and 4 are the second halves of 1 and 2
    command(AT_TEXT | ((line & 1 ? 0x40 : 0) + (line & 2 ? width : 0) + column));
  }

  // What is shown
  void display() { show(SHOW_ON, true); }
  void noDisplay() { show(SHOW_ON, false); }
  void cursor() { show(SHOW_CURSOR, true); }
  void noCursor() { show(SHOW_CURSOR, false); }
  void blink() { show(SHOW_BLINK, true); }
  void noBlink() { show(SHOW_BLINK, false); }
  void cursor_on() { cursor(); }
  void cursor_off() { noCursor(); }
  void blink_on() { blink(); }
  void blink_off() { noBlink(); }

  // Moving the text, and which way it is typed
  void scrollDisplayLeft() { command(SHIFT_TEXT); }
  void scrollDisplayRight() { command(SHIFT_TEXT | SHIFT_RIGHT); }
  void printLeft() { scrollDisplayLeft(); }
  void printRight() { scrollDisplayRight(); }
  void leftToRight() { type(TYPE_FORWARD, true); }
  void rightToLeft() { type(TYPE_FORWARD, false); }
  void shiftIncrement() { leftToRight(); }
  void shiftDecrement() { rightToLeft(); }
  void autoscroll() { type(TYPE_SCROLLS, true); }
  void noAutoscroll() { type(TYPE_SCROLLS, false); }

  // The backlight is a pin of the expander, so any byte sent sets it
  void backlight() { setBacklight(1); }
  void noBacklight() { setBacklight(0); }
  void setBacklight(uint8_t on) {
    light = on ? LCD_BACKLIGHT : LCD_NOBACKLIGHT;
    Wire.beginTransmission(bus);
    Wire.write(light);
    Wire.endTransmission();
  }

  // Characters of your own: 0 to 7, eight rows of five dots
  void createChar(uint8_t number, const uint8_t rows[]) {
    command(AT_SHAPES | (number & 7) << 3);
    for (uint8_t k = 0; k < 8; k++) write(rows[k]);
  }
  void createChar(uint8_t number, uint8_t rows[]) { createChar(number, (const uint8_t *)rows); }
  void load_custom_character(uint8_t number, uint8_t *rows) { createChar(number, rows); }

  // Other displays have these, this one doesn't: they do nothing, so a sketch that calls them still compiles
  void on() {}
  void off() {}
  uint8_t status() { return 0; }
  uint8_t keypad() { return 0; }
  void setDelay(int, int) {}
  void setContrast(uint8_t) {}
  uint8_t init_bargraph(uint8_t) { return 0; }
  void draw_horizontal_graph(uint8_t, uint8_t, uint8_t, uint8_t) {}
  void draw_vertical_graph(uint8_t, uint8_t, uint8_t, uint8_t) {}

  void printstr(const char text[]) { print(text); }
  void command(uint8_t what) { send(what, 0); }
  virtual size_t write(uint8_t letter) { send(letter, PIN_RS); return 1; }
  using Print::write;

private:
  enum { PIN_RS = 0x01, PIN_E = 0x04 };                                     // the expander's pins
  enum { CLEAR = 0x01, HOME = 0x02, TYPING = 0x04, SHOWN = 0x08, SHIFT_TEXT = 0x18, SHIFT_RIGHT = 0x04,
         SIZE = 0x20, TWO_LINES = 0x08, AT_SHAPES = 0x40, AT_TEXT = 0x80 };  // the display's instructions
  enum { TYPE_SCROLLS = 0x01, TYPE_FORWARD = 0x02 };
  enum { SHOW_BLINK = 0x01, SHOW_CURSOR = 0x02, SHOW_ON = 0x04 };

  uint8_t bus, width, height, tall, light, shown, typing;

  void show(uint8_t bit, bool on) { shown = on ? shown | bit : shown & ~bit; command(SHOWN | shown); }
  void type(uint8_t bit, bool on) { typing = on ? typing | bit : typing & ~bit; command(TYPING | typing); }

  /* Half a byte (in bits 4 to 7): put on the pins with E high, then E low. */
  void half(uint8_t pins) { Wire.write(pins | PIN_E); Wire.write(pins); }

  /* A byte, in one message: RS first, so it is steady before E rises. The bus needs longer for the next
     message than the display does for this byte (37 us). */
  void send(uint8_t value, uint8_t rs) {
    const uint8_t always = light | rs;
    Wire.beginTransmission(bus);
    Wire.write(always);
    half((value & 0xF0) | always);
    half((uint8_t)(value << 4) | always);
    Wire.endTransmission();
  }

  /* From whatever state it is in to four data pins: "eight pins" three times, then "four"
     (HD44780 datasheet, figure 24). */
  void start() {
    static const uint8_t pauses[] = {5, 1, 1, 1};                            // ms
    Wire.begin();
    delay(50);
    for (uint8_t k = 0; k < 4; k++) {
      Wire.beginTransmission(bus);
      half((k < 3 ? 0x30 : 0x20) | light);
      Wire.endTransmission();
      delay(pauses[k]);
    }
    command(SIZE | (height > 1 ? TWO_LINES : tall));
    shown = SHOW_ON;
    typing = TYPE_FORWARD;
    command(SHOWN | shown);
    clear();
    command(TYPING | typing);
    home();
  }
};

#endif
