# In-memory stock keyed by medicine name. Resets when the server restarts.
inventory_data: dict[str, int] = {
    "Dengue medicines": 30,
    "Cholera medicines": 30,
}
