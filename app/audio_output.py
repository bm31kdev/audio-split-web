"""Read the default Windows playback device without opening an audio stream."""

import ctypes as ct
import re
import sys
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request

router = APIRouter()

# Apple Support 109525 lists the A-numbers. Bluetooth IDs observed in
# airpods-battery-health are kept distinct from Apple's printed model numbers.
MODELS = (
    ("AirPods Pro 3", "A3063 A3064 A3065", "2027"),
    ("AirPods Pro 2 (USB-C)", "A3047 A3048 A3049", "2024"),
    ("AirPods Pro 2 (Lightning)", "A2931 A2699 A2698", "2014"),
    ("AirPods Pro 1", "A2084 A2083", "200E"),
    ("AirPods Max 2", "A3454", ""),
    ("AirPods Max 1 (USB-C)", "A3184", "201F"),
    ("AirPods Max 1 (Lightning)", "A2096", "200A"),
    ("AirPods 5 (Wireless Charging Case)", "A3439 A3440 A3441", ""),
    ("AirPods 5", "A3531 A3532 A3533", ""),
    ("AirPods 4 (ANC)", "A3056 A3055 A3057", "201B"),
    ("AirPods 4", "A3053 A3050 A3054", "2019"),
    ("AirPods 3", "A2565 A2564", "2013"),
    ("AirPods 2", "A2032 A2031", "200F"),
    ("AirPods 1", "A1523 A1722", "2002"),
)


def identify_airpods(label, product_ids):
    codes = set(re.findall(r"\bA\d{4}\b", label.upper()))
    for model, numbers, _ in MODELS:
        if codes.intersection(numbers.split()):
            return model
    matches = [model for model, _, pid in MODELS if pid and pid in product_ids]
    if len(matches) == 1:
        return matches[0]

    match = re.search(r"\bair\s*pods\b(?:\s+(pro|max)\b)?(?:\s*\(?\s*(?:generation\s+)?([1-5])\b)?", label, re.I)
    if not match:
        return None
    family, generation = match.groups()
    model = "AirPods" + (f" {family.title()}" if family else "")
    model += f" {generation}" if generation else ""
    if model == "AirPods 4" and re.search(r"\bANC\b|noise cancell?ation", label, re.I):
        return "AirPods 4 (ANC)"
    if model == "AirPods 5" and re.search(r"wireless charging", label, re.I):
        return "AirPods 5 (Wireless Charging Case)"
    if model in {"AirPods Pro 2", "AirPods Max 1"}:
        variant = re.search(r"\b(USB[- ]?C|Lightning)\b", label, re.I)
        if variant:
            return model + (" (Lightning)" if variant[1].lower() == "lightning" else " (USB-C)")
    return model


class GUID(ct.Structure):
    _fields_ = [("data", ct.c_ubyte * 16)]

    @classmethod
    def from_string(cls, value):
        return cls.from_buffer_copy(UUID(value).bytes_le)


class PropertyKey(ct.Structure):
    _fields_ = [("guid", GUID), ("pid", ct.c_ulong)]


class PropertyValue(ct.Structure):
    # A PROPVARIANT has an eight-byte header followed by an aligned union.
    _fields_ = [("type", ct.c_ushort), ("reserved", ct.c_ushort * 3), ("union", ct.c_void_p * 2)]


FRIENDLY_NAME = PropertyKey(GUID.from_string("a45c254e-df1c-4efd-8020-67d146a850e0"), 14)
CONTAINER_ID = PropertyKey(GUID.from_string("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c"), 2)


def com_method(interface, slot, result, *args):
    vtable = ct.cast(interface, ct.POINTER(ct.POINTER(ct.c_void_p))).contents
    return ct.WINFUNCTYPE(result, ct.c_void_p, *args)(vtable[slot])


def read_property(ole, store, key, variant_type, convert):
    value = PropertyValue()
    try:
        get_value = com_method(store, 5, ct.c_long, ct.POINTER(PropertyKey), ct.POINTER(PropertyValue))
        if get_value(store, ct.byref(key), ct.byref(value)) >= 0 and value.type == variant_type and value.union[0]:
            return convert(value.union[0])
    finally:
        ole.PropVariantClear(ct.byref(value))
    return None


def bluetooth_product_ids(container):
    if not container or container == bytes(16):
        return set()
    cfg = ct.windll.cfgmgr32
    length = ct.c_ulong()
    enumerator = "BTHENUM"
    # CM_GETIDLIST_FILTER_ENUMERATOR | CM_GETIDLIST_FILTER_PRESENT.
    flags = 0x101
    if cfg.CM_Get_Device_ID_List_SizeW(ct.byref(length), enumerator, flags) != 0 or not 1 <= length.value <= 65536:
        return set()
    ids = ct.create_unicode_buffer(length.value)
    if cfg.CM_Get_Device_ID_ListW(enumerator, ids, length, flags) != 0:
        return set()

    matches = set()
    for instance in "".join(ids).split("\0"):
        product = re.search(r"VID&(?:0001004C|000205AC)_PID&([\dA-F]{4})(?![\dA-F])", instance, re.I)
        if not product:
            continue
        devnode = ct.c_ulong()
        if cfg.CM_Locate_DevNodeW(ct.byref(devnode), instance, 0) != 0:
            continue
        guid, kind, size = GUID(), ct.c_ulong(), ct.c_ulong(16)
        result = cfg.CM_Get_DevNode_PropertyW(
            devnode, ct.byref(CONTAINER_ID), ct.byref(kind), ct.byref(guid), ct.byref(size), 0
        )
        if result == 0 and kind.value == 0x0D and bytes(guid) == container:
            matches.add(product[1].upper())
    return matches


def default_windows_output():
    ole = ct.windll.ole32
    initialized = ole.CoInitializeEx(None, 0)
    if initialized < 0:
        return None
    enumerator, endpoint, store = ct.c_void_p(), ct.c_void_p(), ct.c_void_p()
    try:
        clsid = GUID.from_string("bcde0395-e52f-467c-8e3d-c4579291692e")
        iid = GUID.from_string("a95664d2-9614-4f35-a746-de8db63617e6")
        if ole.CoCreateInstance(ct.byref(clsid), None, 1, ct.byref(iid), ct.byref(enumerator)) < 0:
            return None
        get_default = com_method(enumerator, 4, ct.c_long, ct.c_int, ct.c_int, ct.POINTER(ct.c_void_p))
        if get_default(enumerator, 0, 1, ct.byref(endpoint)) < 0:  # eRender, eMultimedia
            return None
        open_store = com_method(endpoint, 4, ct.c_long, ct.c_ulong, ct.POINTER(ct.c_void_p))
        if open_store(endpoint, 0, ct.byref(store)) < 0:
            return None
        label = read_property(ole, store, FRIENDLY_NAME, 31, ct.wstring_at) or ""
        container = read_property(ole, store, CONTAINER_ID, 72, lambda pointer: ct.string_at(pointer, 16))
        return identify_airpods(label, bluetooth_product_ids(container))
    finally:
        for interface in (store, endpoint, enumerator):
            if interface:
                com_method(interface, 2, ct.c_ulong)(interface)
        ole.CoUninitialize()


@router.get("/api/audio-output")
def audio_output(request: Request):
    if (request.url.hostname not in {"localhost", "127.0.0.1"}
            or not request.client or request.client.host not in {"127.0.0.1", "::1"}
            or request.headers.get("X-AudioSplit-Local") != "1"
            or request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"):
        raise HTTPException(403, "Local AudioSplit requests only.")
    # Return only a recognized product name. Never expose Bluetooth IDs or
    # the friendly name, which can contain the owner's name.
    model = default_windows_output() if sys.platform == "win32" else None
    return {"model": model}
