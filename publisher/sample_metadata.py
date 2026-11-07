"""Screens, Flavors and Products for the sample, taken from the flavor-rules prototype
(prototypes/flavor-rules/data). Nothing here is invented: where the data has no answer the field is null."""
import glob
import json
import os
import re

FLAVOR_RULES_DATA = os.path.join(os.path.dirname(__file__), "..", "prototypes", "flavor-rules", "data")
PAGE_CHROME = "page-chrome"
CHROME_FLAVOR_NAMES = {"site footer", "site navigation menu"}  # gold.json Flavors that are footer / nav chrome


def load_json(name):
    with open(os.path.join(FLAVOR_RULES_DATA, name), encoding="utf-8") as file:
        return json.load(file)


def flavor_id_of(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def load_screen_flavors():
    """Returns {screen id: Flavor name}. A raw tag takes the gold.json Flavor that groups it, or is its own Flavor."""
    screens = load_json("screens.json")
    flavor_of_raw_tag = {tag: flavor for flavor, tags in load_json("gold.json").items() for tag in tags}
    raw_tag_of_screen_number = {}
    for path in sorted(glob.glob(os.path.join(FLAVOR_RULES_DATA, "tags_*.jsonl"))):
        with open(path, encoding="utf-8") as file:
            for line in file:
                row = json.loads(line)
                raw_tag_of_screen_number[row["i"]] = row["flavor"]
    return {
        screen["id"]: flavor_of_raw_tag.get(raw_tag_of_screen_number[number], raw_tag_of_screen_number[number])
        for number, screen in enumerate(screens)
    }


def flavor_id_for_screen(flavor_name):
    return PAGE_CHROME if flavor_name in CHROME_FLAVOR_NAMES else flavor_id_of(flavor_name)
