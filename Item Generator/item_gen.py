
import json
import random
from datetime import datetime, timezone

adjectives = [
    "Wireless", "Portable", "Digital", "Smart", "Premium",
    "Compact", "Heavy Duty", "Standard", "Advanced", "Mini",
    "Professional", "Gaming", "Ergonomic", "Modern", "Classic",
    "Industrial", "Lightweight", "Rechargeable", "Universal", "Basic"
]

products = [
    "Keyboard", "Mouse", "Monitor", "Headphones", "Laptop",
    "Charger", "USB Cable", "Speaker", "Microphone", "Camera",
    "Router", "Printer", "Tablet", "Phone", "Webcam",
    "Desk", "Chair", "Lamp", "Scanner", "Projector",
    "Hard Drive", "Flash Drive", "Power Bank", "Adapter", "Fan",
    "Calculator", "Notebook", "Backpack", "Tripod", "Controller"
]

# Generate all possible combinations
all_names = [
    f"{adj} {product}"
    for adj in adjectives
    for product in products
]

# Randomly select 500 unique names
selected_names = random.sample(all_names, 500)

items = []

for i, name in enumerate(selected_names, start=503):
    item = {
        "item_id": i,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": "admin1",
        "description": f"Inventory item: {name}",
        "location": random.choice([
            "Warehouse A",
            "Warehouse B",
            "Office"
        ]),
        "name": name,
        "name_lower": name.lower(),
        "quantity": random.randint(1, 100)
    }

    items.append(item)

# Export JSON
with open("items.json", "w", encoding="utf-8") as file:
    json.dump(items, file, indent=4, ensure_ascii=False)

print(f"Successfully generated {len(items)} unique items!")
