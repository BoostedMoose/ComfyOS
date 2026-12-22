"""Wake on LAN: MAC addresses, the magic packet and the neighbour table – without any network access.

A sleeping computer keeps its network card listening for one special packet: six times FF, then its own MAC
address 16 times. Its content decides, not its address – so it goes to every device of the home network
(broadcast), because a computer that is off has no IP address.
"""
from __future__ import annotations

import re
from pathlib import Path

from plugin_api import PluginError

BROADCAST_ADDRESS = "255.255.255.255"
WAKE_PORT = 9                                   # "discard": the usual port for Wake on LAN
NEIGHBOUR_TABLE = Path("/proc/net/arp")         # Linux: IPv4 address -> MAC of devices seen lately, readable for all
MAC_HELP = ("ComfyOS findet die MAC-Adresse nicht. Trag sie ein: Windows zeigt sie mit „ipconfig /all“ als "
            "„Physische Adresse“, Linux mit „ip link“, der Mac in den Netzwerk-Einstellungen – oder schau im Router nach.")

_MAC_PATTERN = re.compile(r"[0-9A-F]{2}(?::[0-9A-F]{2}){5}|[0-9A-F]{2}(?:-[0-9A-F]{2}){5}|[0-9A-F]{12}")
_ENTRY_COMPLETE = 0x2                           # flag of the neighbour table: the device answered


def normalized_mac(text: str) -> str:
    """Return a MAC address as "AA:BB:CC:DD:EE:FF". Accepts colons, dashes or no separators; raises PluginError
    for anything else and for addresses that belong to no single device."""
    upper = text.strip().upper()
    if not _MAC_PATTERN.fullmatch(upper):
        raise PluginError("Bitte eine MAC-Adresse wie AA:BB:CC:DD:EE:FF angeben.")
    raw = bytes.fromhex(upper.replace(":", "").replace("-", ""))
    is_group_address = bool(raw[0] & 1)             # multicast, and with it FF:FF:FF:FF:FF:FF
    if is_group_address or not any(raw):
        raise PluginError("Diese MAC-Adresse gehört zu keinem einzelnen Gerät.")
    return raw.hex(":").upper()


def magic_packet(mac: str) -> bytes:
    """Return the packet that wakes the computer with this (normalized) MAC address."""
    return b"\xff" * 6 + bytes.fromhex(mac.replace(":", "")) * 16


def neighbour_mac(address: str, table: Path) -> str | None:
    """Return the MAC address of an IPv4 address from the neighbour table, or None (not listed, not Linux)."""
    try:
        lines = table.read_text(encoding="ascii", errors="replace").splitlines()[1:]
    except OSError:
        return None
    for line in lines:
        columns = line.split()                      # IP address, HW type, flags, HW address, mask, device
        if len(columns) < 4 or columns[0] != address:
            continue
        try:
            if int(columns[2], 16) & _ENTRY_COMPLETE:
                return normalized_mac(columns[3])
        except (ValueError, PluginError):
            continue                                # an entry without a usable address; there may be one per interface
    return None
