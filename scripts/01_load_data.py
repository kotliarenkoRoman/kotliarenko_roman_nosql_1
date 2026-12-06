import os
import ast
import pandas as pd
from pymongo import MongoClient
from tqdm import tqdm
from dotenv import load_dotenv
from pathlib import Path

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
print(ENV_PATH, ENV_PATH.exists())

load_dotenv(ENV_PATH)

MONGO_URI = os.environ["MONGODB_URI"]
DB_NAME = "spotify"
# CSV_PATH = "dataset.csv"     # шлях до завантаженого файлу з Kaggle
CSV_PATH = Path(__file__).resolve().parent.parent / "dataset.csv"
KAGGLE_DATASET = "maharshipandya/-spotify-tracks-dataset"
BATCH_SIZE = 1000

# load data from kaggle
if not CSV_PATH.exists() or CSV_PATH.stat().st_size == 0:
    from kaggle.api.kaggle_api_extended import KaggleApi
    api = KaggleApi()
    api.authenticate()
    api.dataset_download_files(KAGGLE_DATASET, path=CSV_PATH.parent, unzip=True)
    print(f"Завантажено {CSV_PATH} ({CSV_PATH.stat().st_size} байт)")

client = MongoClient(MONGO_URI)
db = client[DB_NAME]

# Видаляємо колекцію якщо існує — для ідемпотентного повторного запуску
db["tracks_raw"].drop()


df = pd.read_csv(CSV_PATH)
print(f"Завантажуємо{len(df)} треків...")


# Приводимо типи
df["explicit"] = df["explicit"].astype(bool)


# Цілі числа
int_cols = ["popularity", "duration_ms", "key", "mode", "time_signature"]
for col in int_cols:
    df[col] = df[col].astype(int)


# Числа з плаваючою точкою
float_cols = [
    "danceability", "energy", "loudness", "speechiness",
    "acousticness", "instrumentalness", "liveness",
    "valence", "tempo"
]
for col in float_cols:
    df[col] = df[col].astype(float)

# Прибираємо записи, в яких немає виконавця або назви треку
query = df["artists"].isna() | df["track_name"].isna()
records = df[~query].to_dict("records")


# Завантажуємо батчами — вставка 114k документів однією операцією може впасти по пам'яті
for i in tqdm(range(0, len(records), BATCH_SIZE)):
    db["tracks_raw"].insert_many(records[i : i + BATCH_SIZE])


print(f"Завантажено документів:{db['tracks_raw'].count_documents({})}")
print(f"Приклад документа:")
print(db["tracks_raw"].find_one())