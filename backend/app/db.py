from prisma import Prisma

# Instance unique partagée par toute l'app — connectée/déconnectée dans le lifespan de main.py.
db = Prisma()
