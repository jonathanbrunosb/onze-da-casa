"""Pipeline da base mundial do Onze da Casa.

Etapas: discover → sync → validate → build → report → verify.
Dados de terceiros nunca são executados: só lidos como dados (Parquet, JSON, CSV, TOML).
"""
