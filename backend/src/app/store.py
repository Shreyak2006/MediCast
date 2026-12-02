# In-memory stock keyed by medicine name. Resets when the server restarts.
inventory_data: dict[str, dict[str, int | None]] = {
    "Dengue medicines": {"quantity": 30, "yearly_sales": None},
    "Cholera medicines": {"quantity": 30, "yearly_sales": None},
}


def get_inventory_item(medicine: str) -> dict[str, int | None] | None:
    item = inventory_data.get(medicine)
    if item is None:
        return None
    if isinstance(item, int):
        normalized = {"quantity": item, "yearly_sales": None}
        inventory_data[medicine] = normalized
        return normalized
    item.setdefault("yearly_sales", None)
    return item
