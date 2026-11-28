"""Constants for the Ujin Smart Home integration."""

DOMAIN = "ujin"
PLATFORMS = ["switch", "sensor", "binary_sensor", "climate", "number", "light", "valve"]

SIGNAL_DEVICE_ADDED = f"{DOMAIN}_device_added"
SIGNAL_DEVICE_UPDATED = f"{DOMAIN}_device_updated"
SIGNAL_IR_RECEIVED = f"{DOMAIN}_ir_received"

DEFAULT_PORT = 30300
DISCOVERY_INTERVAL = 120
DEVICE_TIMEOUT = 300
DIMMER_TIMEOUT = 90
AVAILABILITY_REFRESH_INTERVAL = 30
PERSISTENCE_INTERVAL = 30
PERSISTED_DEVICES_KEY = "ujin_local_devices"

API_BASE_URL = "https://api-product.mysmartflat.ru"
API_AUTH_EMAIL_SEND = "/api/v1/auth/code/email/send/"
API_AUTH_EMAIL_VERIFY = "/api/v1/auth/code/email/auth/"
API_AUTH_USER = "/api/v1/auth/user/"
API_PROFILE_OBJECTS = "/api/v4/mobile/profile/objects/select/"
API_DEVICES_MAIN = "/api/devices/main/"
API_SEND_SIGNAL = "/api/apartment/send-signal/"
API_APP_PARAM = "ujin"
API_PLATFORM_PARAM = "ios"

RELAY_KEYS = tuple(f"rele{i}" for i in range(1, 9))
RELAY_INPUT_KEYS = tuple(f"in{i}" for i in range(1, 9))
HEAT_RELAY_KEYS = ("rele-t", "heat_rele", "rele_heat", "heating")
TARGET_TEMPERATURE_KEYS = ("treg", "t_set", "tset", "set_temp", "target_temp")
CURRENT_TEMPERATURE_KEYS = ("term", "temp", "t")
WRITABLE_TARGET_TEMPERATURE_KEYS = ("treg", "t_set")
DEFAULT_TARGET_TEMPERATURE_KEY = "treg"
THERMOSTAT_MODEL_MARKERS = ("trm", "термостат", "thermo", "heat")
LEAK_KEYS = ("leak", "leak1", "leak2")
MOTION_KEYS = ("pir",)
VALVE_KEYS = ("valve1", "valve2", "valve")
IR_RAW_KEYS = ("irraw",)

# --- Thermostat (ujin-potato-trm-m1) ---
TREG_TYPE_KEY = "treg-type"          
TREG_ERR_KEY = "treg-err"            
RELE_T_KEY = "rele-t"                
TERM_EN_KEY = "term-en"              
TARGET_MIN_KEYS = ("tmn2",)
TARGET_MAX_KEYS = ("tmxs2",)
FLOOR_TEMPERATURE_KEY = "term-sex"
AIR_TEMPERATURE_KEY = "term"
DISPLAY_BRIGHTNESS_KEY = "br-lcd"    
CHILD_LOCK_KEY = "kid-bl"            
POWER_LOSS_MEMORY_KEY = "lkw-flag"   

# --- Leak Controller (ujin-zld-m1) ---
LEAK_CONTROLLER_MODEL = "zld-m1"
LEAK_VALVE_KEY = "rele-w"            # 1 = закрыт, 0 = открыт
LEAK_ALARM_KEY = "alarm"             # 1 = тревога
LEAK_SENSOR_KEY = "int-sen"          # 1 = протечка (в корне или в sn)
LEAK_BUZZER_KEY = "en-bz"            # 1 = зуммер включен
LEAK_SENSOR_TABLE_KEY = "ss-tbl"     # Таблица сенсоров
LEAK_SHOW_ME_KEY = "show-you"        # Поиск устройства

# --- Диагностика ---
BOARD_TEMPERATURE_KEY = "brd-term"   
IP_ADDRESS_KEY = "ip"                

CURATED_SENSOR_KEYS = frozenset(
    (
        "term",
        "term-sex",
        "brd-term",
        "ip",
        "hum",
        "lux",
        "co2",
        "rssi",
        "pir",
        "in1-mea",
        "in2adc",
        "in2-hyst",
        "imp1",
        "treg_err",
        "rele_t_heat",
    )
)

DIMMER_MODEL_MARKERS = ("dim", "rgb", "lamp", "swd")
PULSE_MODEL_MARKERS = ("pulse",)
MODEL_MOTION_MARKERS = ("pir", "motion", "pulse")

MODEL_SENSOR_PROFILES = {
    "term": ("term", "hum"),
    "multisens": ("term", "hum", "lux", "co2", "rssi"),
    "pulse": ("term", "hum", "lux", "co2", "pir", "rssi", "in1-mea", "in2adc"),
}

SECRET_KEYS = frozenset(("token",))
