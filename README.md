![Logo](admin/victron-ble.png)

# ioBroker.victron-ble

[![NPM version](https://img.shields.io/npm/v/iobroker.victron-ble.svg)](https://www.npmjs.com/package/iobroker.victron-ble)
[![Downloads](https://img.shields.io/npm/dm/iobroker.victron-ble.svg)](https://www.npmjs.com/package/iobroker.victron-ble)
![Test and Release](https://github.com/ioBroker/ioBroker.victron-ble/workflows/Test%20and%20Release/badge.svg)

Reads the live values of [Victron Energy](https://www.victronenergy.com/) devices over Bluetooth: SmartSolar and BlueSolar charge controllers,
SmartShunt and BMV-712, Smart Battery Sense, Orion Smart and Orion XS, Blue Smart chargers, Phoenix inverters,
MultiPlus/Quattro (VE.Bus), Multi RS, Lynx Smart BMS, Lithium Battery Smart and Smart BatteryProtect.

The devices broadcast their values in Bluetooth advertisements ("Instant Readout"). The adapter only listens:
it does not connect to the devices, so VictronConnect can still be used at the same time.

The advertisements are received either

- with an **own Bluetooth controller** of the host (default), or
- through the [ble-gateway](https://github.com/ioBroker/ioBroker.ble-gateway) adapter, which shares one controller
  between several adapters (e.g. together with Mopeka or WattCycle).

If the devices are connected to a GX device (Cerbo GX, Venus OS), the adapters for the GX are the better choice:
they also show the history and settings. This adapter is meant for installations without a GX, e.g. on a boat
or in a camper with a Raspberry Pi.

## Setup

1. In VictronConnect, open each device, go to the settings (gear icon) → ⋮ → *Product info*, and switch on
   *Instant readout via Bluetooth*. Below it, *Instant readout details* → *Show* shows the encryption key of the
   device (32 hex digits).
2. In the settings of the instance, choose the *Bluetooth source*: an own controller of the host (selected by its
   MAC address), or a `ble-gateway` instance, which has to be installed and running then. Save.
3. With the instance running, *Search for Victron devices* listens for 10 seconds and adds the devices found to the
   table. Enter the encryption key of each device and save.

Without a key the adapter only shows whether the device is received (`reachable`, `rssi`, `model`).

The keys are stored encrypted in the settings of the instance.

## Device manager

The tab *Device manager* of the instance settings, after *Main settings*, and the admin under *Devices* show a card
for every configured device with its reception, signal strength, alarm and its main values (state of charge, PV power,
voltage, current, AC power, yield, temperature, as far as the device sends them). The details show all values. Devices
can be searched and added there as well, and edited (name, key), switched off or deleted. Changes are saved in the
settings of the instance, which then restarts.

## States

Each device gets a folder named after its MAC address (without colons) with

| State | Meaning |
|---|---|
| `reachable` | Advertisements of the device are received |
| `unreachable` | The opposite of `reachable`: no advertisements of the device are received |
| `rssi` | Signal strength in dBm |
| `lastSeen` | Time of the last advertisement |
| `model` | Model, e.g. "SmartSolar MPPT 100/30" |
| `deviceType` | Kind of record the device sends, e.g. "Solar charger" |

and the values the device sends, depending on its kind:

| Kind | Values |
|---|---|
| Solar charger | `chargeState`, `chargerError`, `batteryVoltage`, `batteryCurrent`, `yieldToday` (kWh), `pvPower`, `loadCurrent` |
| Battery monitor (SmartShunt, BMV) | `voltage`, `current`, `soc`, `consumedAh`, `remainingTime` (min), `alarm`, `alarmText`, `auxMode` and, depending on the aux input, `starterVoltage`, `midpointVoltage` or `temperature` |
| Smart Battery Sense | `voltage`, `temperature` |
| DC energy meter | `meterType`, `voltage`, `current`, `alarm`, `alarmText`, `auxMode`, `starterVoltage` or `temperature` |
| DC/DC converter (Orion Smart) | `chargeState`, `chargerError`, `inputVoltage`, `outputVoltage`, `offReason`, `offReasonText` |
| Orion XS | `chargeState`, `chargerError`, `inputVoltage`, `inputCurrent`, `outputVoltage`, `outputCurrent`, `offReason`, `offReasonText` |
| AC charger (Blue Smart, Phoenix Smart) | `chargeState`, `chargerError`, `output1Voltage` … `output3Current`, `temperature`, `acCurrent` |
| Inverter (Phoenix) | `deviceState`, `alarm`, `alarmText`, `batteryVoltage`, `acApparentPower`, `acVoltage`, `acCurrent` |
| VE.Bus (MultiPlus, Quattro) | `deviceState`, `vebusError`, `batteryVoltage`, `batteryCurrent`, `acInState`, `acInPower`, `acOutPower`, `alarmLevel`, `batteryTemperature`, `soc` |
| Multi RS | `deviceState`, `chargerError`, `batteryVoltage`, `batteryCurrent`, `acInState`, `acInPower`, `acOutPower`, `pvPower`, `yieldToday` |
| Lynx Smart BMS | `voltage`, `current`, `soc`, `consumedAh`, `remainingTime`, `batteryTemperature`, `errorFlags`, `alarmFlags`, `ioStatus` |
| Lithium Battery Smart | `batteryVoltage`, `cell1Voltage` … `cell8Voltage`, `batteryTemperature`, `balancerStatus`, `bmsFlags`, `errorFlags` |
| Smart BatteryProtect | `deviceState`, `outputState`, `chargerError`, `inputVoltage`, `outputVoltage`, `alarm`, `warning`, `offReason` and their texts |

States, errors and modes are numbers with their names in the object (e.g. charge state 3 = "Bulk"). Values the
device reports as "not available" are `null`, and so are values it no longer sends, e.g. `temperature` after the aux
input was switched to the starter battery. The states are updated at most every *update interval* seconds (default 5,
1 to 3600), and only when the value changed.

A device that is switched off in the settings keeps its states. If a device is deleted from the settings, its states
are deleted too, unless one of them has custom settings (e.g. of a history adapter): then a warning is logged and all
of them stay.

Not supported yet: Inverter RS and GX devices. Their advertisements are logged once as a warning; please open an
issue with that log line.

## Requirements

- js-controller 7.0.7 or newer and admin 8.3.10 or newer.
- With an own controller: Linux with BlueZ (`apt install bluez libbluetooth-dev`) and access to the HCI
  socket (typically root or `setcap`). A controller can be opened by only one adapter: if several adapters need
  it, use `ble-gateway`. If the controller is lost (e.g. a USB dongle that hangs and comes back as another hciX), the
  adapter restarts itself and opens it again by its MAC address. If the controller is missing at the start, the
  adapter tries again every minute.
- With `ble-gateway`: a running `ble-gateway` instance; this adapter then needs no Bluetooth access of its own and
  also runs on Windows and macOS.

## Credits

The record layouts and the product names follow [victron-ble](https://github.com/keshavdv/victron-ble) by
Keshav Varma (public domain), which is also the source of the test data.

## Changelog
<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
* (@GermanBluefox) A key that was encrypted on another system is always kept as it is; in rare cases it was replaced by random characters

### 0.1.4 (2026-12-31)
* (@GermanBluefox) The encryption keys of the devices are stored encrypted, existing keys are converted on the first start; js-controller 7.0.7 or newer is needed
* (@GermanBluefox) Added the state `unreachable` (role `indicator.maintenance.unreach`), `reachable` stays
* (@GermanBluefox) Disabled devices keep their objects, and objects of deleted devices stay if one of their states has custom settings, e.g. of a history adapter
* (@GermanBluefox) The adapter tries again every minute if the Bluetooth controller is missing at the start
* (@GermanBluefox) Values a device no longer sends are set to `null`; names of states changed by the user are kept; `rssi` has the role `value.rssi`
* (@GermanBluefox) Values received while the states are written are no longer lost; the update interval is limited to 1 to 3600 s in the code too
* (@GermanBluefox) The adapter always runs in its own process: in compact mode it could not open a lost Bluetooth controller again
* (@GermanBluefox) Corrected the README: an own controller needs Linux, on macOS only ble-gateway can be used

### 0.1.3 (2026-12-12)
* (@GermanBluefox) Updated CI configuration: tests on Windows, testing-action-check locked to major version (#2)
* (@GermanBluefox) `@stoprocent/bluetooth-hci-socket` is an optional dependency (as in noble), `@iobroker/adapter-dev` for the translations, `@tsconfig/node22` for the type checking, CHANGELOG_OLD.md for older changelog entries

### 0.1.2 (2026-12-03)
* (@GermanBluefox) The instance settings have tabs: first the settings with the device search, then the device manager

### 0.1.1 (2026-12-02)
* (@GermanBluefox) The repository URL in `package.json` has the form npm expects (`git+https://...git`)

### 0.1.0 (2026-12-02)
* (@GermanBluefox) Initial release


Older changes: [CHANGELOG_OLD.md](CHANGELOG_OLD.md)

## License
MIT License

Copyright (c) 2026-2027 bluefox <dogafox@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
