/* WiFiEspAT.h: Wi-Fi for an Arduino through an ESP8266 (ESP-01) with AT firmware 1.7, on any serial port.
   Part of Circuit Lab. Copyright (c) 2026 Nemes Dániel, MIT License.

   Written for Circuit Lab from Espressif's description of the AT commands. Its classes and functions have the
   names of Arduino's own Wi-Fi libraries (and of the library WiFiEspAT, whose name it takes so that a sketch
   works with either); none of the code comes from another library.

   What arrives waits in the module until it is asked for (AT+CIPRECVMODE=1), so nothing is lost on a slow
   port; what is printed is gathered and sent in larger pieces. */
#ifndef WiFiEspAT_h
#define WiFiEspAT_h

#include <Arduino.h>
#include <Client.h>
#include <IPAddress.h>
#include <Server.h>

enum {
  WL_NO_SHIELD = 255, WL_NO_MODULE = 255, WL_IDLE_STATUS = 0, WL_NO_SSID_AVAIL, WL_SCAN_COMPLETED,
  WL_CONNECTED, WL_CONNECT_FAILED, WL_CONNECTION_LOST, WL_DISCONNECTED
};

class EspAtDriver {
public:
  static const uint8_t LINKS = 5, NONE = 255;
#if RAMEND > 4000
  static const uint8_t CHUNK = 64;
#else
  static const uint8_t CHUNK = 40;
#endif

  bool init(Stream &port) {
    io = &port;
    io->setTimeout(1000);
    ready = false;
    for (uint8_t i = 0; i < 6 && !ready; i++) {          // (it may still be starting)
      io->print(F("AT\r\n"));
      ready = answer(500);
    }
    if (!ready) return false;
    io->print(F("ATE0\r\n")); answer(1000);
    io->print(F("AT+CWMODE=1\r\n")); answer(1000);
    io->print(F("AT+CIPMUX=1\r\n")); answer(1000);
    io->print(F("AT+CIPRECVMODE=1\r\n"));
    return answer(1000);
  }

  uint8_t join(const char *name, const char *password) {
    if (!ready) return WL_NO_MODULE;
    flush();
    joined = false;
    io->print(F("AT+CWJAP=")); quoted(name); io->write(','); quoted(password ? password : ""); end();
    if (answer(20000)) joined = true;
    return joined ? WL_CONNECTED : WL_CONNECT_FAILED;
  }
  void leave() { if (!ready) return; flush(); io->print(F("AT+CWQAP\r\n")); answer(2000); joined = false; }
  uint8_t status() { if (!ready) return WL_NO_MODULE; poll(); return joined ? WL_CONNECTED : WL_DISCONNECTED; }

  /** A command, and the text between the first quotes of the answer's line that starts with `head`. */
  bool ask(const __FlashStringHelper *command, const char *head, char *out, uint8_t size) {
    if (!ready) return false;
    flush();
    io->print(command); end();
    want = head; found = out; room = size; out[0] = 0;
    const bool good = answer(3000);
    want = 0;
    return good && out[0];
  }

  uint8_t open(const char *host, uint16_t port, bool secure) {
    if (!ready) return NONE;
    flush(); poll();
    uint8_t k = LINKS;
    while (k-- > 0) if (!(live & bit(k)) && !(waiting & bit(k))) break;          // (from the last: callers get the first ones)
    if (k == NONE) return NONE;
    forget(k);
    io->print(F("AT+CIPSTART=")); io->print(k); io->print(secure ? F(",\"SSL\",") : F(",\"TCP\",")); quoted(host); io->write(','); io->print(port); end();
    calling = k;
    const bool good = answer(12000);
    calling = NONE;
    if (!good) return NONE;
    live |= bit(k); theirs &= ~bit(k);
    return k;
  }
  void close(uint8_t k) {
    if (k >= LINKS) return;
    if (outLink == k) flush();
    if (live & bit(k)) { io->print(F("AT+CIPCLOSE=")); io->print(k); end(); answer(2000); }
    forget(k);
  }
  bool serve(uint16_t port) {
    if (!ready) return false;
    flush();
    io->print(F("AT+CIPSERVER=1,")); io->print(port); end();
    return answer(2000);
  }
  bool alive(uint8_t k) { poll(); return k < LINKS && (live & bit(k)); }
  /** A link that someone else opened, with something to read. */
  uint8_t caller() {
    flush(); poll();
    for (uint8_t k = 0; k < LINKS; k++) if ((theirs & bit(k)) && available(k)) return k;
    return NONE;
  }

  int available(uint8_t k) {
    if (k >= LINKS) return 0;
    if (at[k] < got[k]) return got[k] - at[k];
    flush(); poll();
    if (!(waiting & bit(k))) return 0;
    at[k] = got[k] = 0;
    io->print(F("AT+CIPRECVDATA=")); io->print(k); io->write(','); io->print(CHUNK); end();
    filling = k;
    waiting &= ~bit(k);
    const bool good = answer(3000);
    filling = NONE;
    if (good && got[k] == CHUNK) waiting |= bit(k);          // (there may be more)
    return got[k];
  }
  int read(uint8_t k) { return available(k) ? in[k][at[k]++] : -1; }
  int peek(uint8_t k) { return available(k) ? in[k][at[k]] : -1; }

  size_t write(uint8_t k, const uint8_t *b, size_t n) {
    if (k >= LINKS || !(live & bit(k))) return 0;
    if (outLink != k) flush();
    outLink = k;
    for (size_t i = 0; i < n; i++) { out[outN++] = b[i]; if (outN == CHUNK) { flush(); outLink = k; } }
    return n;
  }
  void flush() {
    if (!outN) return;
    const uint8_t n = outN, k = outLink;
    outN = 0; outLink = NONE;
    if (!(live & bit(k))) return;
    io->print(F("AT+CIPSEND=")); io->print(k); io->write(','); io->print(n); end();
    prompt = true;
    const bool good = answer(2000);
    prompt = false;
    if (!good) return;
    io->write(out, n);
    answer(5000);
  }
  /** Whatever the module says by itself: who came, who left, what waits. */
  void poll() { if (ready) while (io->available()) if (take(io->read())) lineDone(); }

private:
  Stream *io = 0;
  bool ready = false, joined = false, prompt = false;
  uint8_t live = 0, theirs = 0, waiting = 0, calling = NONE, filling = NONE;          // (a bit for each link)
  uint8_t in[LINKS][CHUNK], at[LINKS] = {}, got[LINKS] = {};
  uint8_t out[CHUNK], outN = 0, outLink = NONE;
  char line[48]; uint8_t n = 0;
  const char *want = 0; char *found = 0; uint8_t room = 0;
  int8_t result = 0;

  void end() { io->print(F("\r\n")); }
  void quoted(const char *s) { io->write('"'); for (; *s; s++) { if (*s == '"' || *s == '\\' || *s == ',') io->write('\\'); io->write(*s); } io->write('"'); }
  void forget(uint8_t k) { live &= ~bit(k); theirs &= ~bit(k); waiting &= ~bit(k); at[k] = got[k] = 0; }

  bool take(int c) {                                             // (true at the end of a line)
    if (c < 0 || c == '\r') return false;
    if (c == '\n') { line[n] = 0; return true; }
    if (n < sizeof(line) - 1) line[n++] = c;
    return false;
  }
  void lineDone() {
    n = 0;
    if (!line[0]) return;
    if (!strcmp_P(line, PSTR("OK")) || !strcmp_P(line, PSTR("SEND OK"))) result = prompt && line[0] == 'O' ? result : 1;
    else if (!strcmp_P(line, PSTR("ERROR")) || !strcmp_P(line, PSTR("FAIL")) || !strcmp_P(line, PSTR("SEND FAIL"))) result = -1;
    else if (!strcmp_P(line, PSTR("WIFI GOT IP"))) joined = true;
    else if (!strcmp_P(line, PSTR("WIFI DISCONNECT"))) { joined = false; live = theirs = 0; }
    else if (!strncmp_P(line, PSTR("+IPD,"), 5)) { const uint8_t k = line[5] - '0'; if (k < LINKS) waiting |= bit(k); }
    else if (line[1] == ',' && line[0] >= '0' && line[0] < '0' + LINKS) {
      const uint8_t k = line[0] - '0';
      if (!strcmp_P(line + 2, PSTR("CONNECT"))) { if (k != calling) { forget(k); theirs |= bit(k); } live |= bit(k); }
      else if (!strcmp_P(line + 2, PSTR("CLOSED"))) live &= ~bit(k);          // (what it had sent can still be read)
    }
    if (want && !strncmp(line, want, strlen(want))) {
      const char *p = strchr(line, '"');
      if (p) p++; else p = line + strlen(want);
      uint8_t i = 0;
      while (*p && *p != '"' && i < room - 1) found[i++] = *p++;
      found[i] = 0;
    }
  }
  /** Reads on until the command is done: true for OK. */
  bool answer(unsigned long most) {
    const unsigned long from = millis();
    result = 0;
    while (!result && millis() - from < most) {
      if (!io->available()) continue;
      const int c = io->read();
      if (prompt && c == '>' && n == 0) return true;
      if (take(c)) { lineDone(); continue; }
      // +CIPRECVDATA,<n>:<the bytes themselves>
      if (filling != NONE && c == ':' && !strncmp_P(line, PSTR("+CIPRECVDATA"), 12)) {
        line[n] = 0;
        const uint8_t size = atoi(line + 13);
        n = 0;
        got[filling] = io->readBytes(in[filling], size < CHUNK ? size : CHUNK);
      }
    }
    return result > 0;
  }
};
inline EspAtDriver &espAt() { static EspAtDriver driver; return driver; }

class WiFiClient : public Client {
public:
  WiFiClient(uint8_t k = EspAtDriver::NONE) : link(k) {}
  virtual int connect(const char *host, uint16_t port) { stop(); link = espAt().open(host, port, false); return link != EspAtDriver::NONE; }
  virtual int connect(IPAddress ip, uint16_t port) {
    char s[16]; char *p = s;
    for (uint8_t i = 0; i < 4; i++) { utoa(ip[i], p, 10); p += strlen(p); *p++ = i < 3 ? '.' : 0; }
    return connect(s, port);
  }
  int connectSSL(const char *host, uint16_t port) { stop(); link = espAt().open(host, port, true); return link != EspAtDriver::NONE; }
  virtual size_t write(uint8_t b) { return espAt().write(link, &b, 1); }
  virtual size_t write(const uint8_t *b, size_t n) { return espAt().write(link, b, n); }
  using Print::write;
  virtual int available() { return espAt().available(link); }
  virtual int read() { return espAt().read(link); }
  virtual int read(uint8_t *b, size_t n) { size_t i = 0; for (; i < n; i++) { const int c = read(); if (c < 0) break; b[i] = c; } return i ? (int)i : -1; }
  virtual int peek() { return espAt().peek(link); }
  virtual void flush() { espAt().flush(); }
  virtual void stop() { if (link != EspAtDriver::NONE) espAt().close(link); link = EspAtDriver::NONE; }
  virtual uint8_t connected() { return link != EspAtDriver::NONE && (available() || espAt().alive(link)); }
  virtual operator bool() { return link != EspAtDriver::NONE; }
  bool operator==(const WiFiClient &other) const { return link == other.link; }

protected:
  uint8_t link;
};

class WiFiSSLClient : public WiFiClient {
public:
  virtual int connect(const char *host, uint16_t port) { return connectSSL(host, port); }
  using WiFiClient::connect;
};

class WiFiServer : public Server {
public:
  WiFiServer(uint16_t p) : port(p) {}
  virtual void begin() { espAt().serve(port); }
  /** Someone who has sent something, or nobody (false). */
  WiFiClient available() { return WiFiClient(espAt().caller()); }
  virtual size_t write(uint8_t) { return 0; }          // (print to the client instead)
  virtual size_t write(const uint8_t *, size_t) { return 0; }

private:
  uint16_t port;
};

class WiFiClass {
public:
  bool init(Stream &port) { return espAt().init(port); }
  int begin(const char *name, const char *password = "") { return espAt().join(name, password); }
  uint8_t status() { return espAt().status(); }
  void disconnect() { espAt().leave(); }
  IPAddress localIP() {
    char s[16]; IPAddress ip(0, 0, 0, 0);
    if (espAt().ask(F("AT+CIFSR"), "+CIFSR:STAIP", s, sizeof(s))) ip.fromString(s);
    return ip;
  }
  /** The time from the internet: first sntp(), then getTime(), the seconds since 1970 (0: not known yet). */
  bool sntp(const char *server = "pool.ntp.org") {
    char s[2]; (void)server;
    espAt().ask(F("AT+CIPSNTPCFG=1,0,\"pool.ntp.org\""), "#", s, sizeof(s));
    return true;
  }
  unsigned long getTime() {
    char s[32];                                              // Thu Dec 24 14:48:05 2026
    if (!espAt().ask(F("AT+CIPSNTPTIME?"), "+CIPSNTPTIME:", s, sizeof(s)) || strlen(s) < 20) return 0;
    const char *months = "JanFebMarAprMayJunJulAugSepOctNovDec";
    char *p = s + 4, *q;
    uint8_t m = 0;
    while (m < 11 && strncmp(months + 3 * m, p, 3)) m++;
    const long d = strtol(p + 3, &q, 10), hh = strtol(q, &q, 10), mm = strtol(q + 1, &q, 10), ss = strtol(q + 1, &q, 10);
    const long y = strtol(q, 0, 10);
    if (y < 2020) return 0;
    const long a = m < 2 ? y - 1 : y, k = m < 2 ? m + 10 : m - 2;          // (years that begin in March: the leap day comes last)
    const long days = 365L * a + a / 4 - a / 100 + a / 400 + (153L * k + 2) / 5 + d - 1 - 719468L;
    return days * 86400UL + hh * 3600UL + mm * 60UL + ss;
  }
};
static WiFiClass WiFi __attribute__((unused));

#endif
