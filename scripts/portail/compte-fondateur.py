#!/usr/bin/env python3
"""Portail unifié d'Aumatly : compte du fondateur dans la base d'OpenWebUI.

Sans compte (WEBUI_AUTH=False), OpenWebUI travaille au nom d'un administrateur « admin@localhost ». Avec le portail
unifié, la connexion passe par le compte Aumatly : cet administrateur prend l'adresse du fondateur, pour garder ses
discussions et son rôle. Le retour au portail sans compte lui rend « admin@localhost » (sinon OpenWebUI refuse de
démarrer sans compte quand des utilisateurs existent).

Chaque changement est précédé d'une sauvegarde complète de la base (API de sauvegarde de SQLite, journal compris).
Rien n'est fait si la base ne ressemble pas à ce qui est attendu. OpenWebUI doit être arrêté.

Usage : python compte-fondateur.py <webui.db> --vers <adresse> | --retour <adresse>
Affiche une ligne : « fait <sauvegarde> », « deja » ou « rien <raison> ».
"""
import datetime
import sqlite3
import sys

ADRESSE_SANS_COMPTE = 'admin@localhost'


def sauvegarder(base, chemin):
    horodatage = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    destination = f'{chemin}.avant-portail-{horodatage}'
    copie = sqlite3.connect(destination)
    try:
        base.backup(copie)
    finally:
        copie.close()
    return destination


def renommer(chemin, depuis, vers):
    base = sqlite3.connect(chemin, timeout=10)
    try:
        utilisateurs = base.execute('select id, lower(email), role from user').fetchall()
        if any(email == vers for _, email, _ in utilisateurs):
            return 'deja'
        cibles = [identifiant for identifiant, email, role in utilisateurs if email == depuis and role == 'admin']
        if len(cibles) != 1:
            return f'rien (aucun administrateur unique « {depuis} »)'
        sauvegarde = sauvegarder(base, chemin)
        with base:
            base.execute('update user set email = ? where id = ?', (vers, cibles[0]))
            base.execute('update auth set email = ? where id = ?', (vers, cibles[0]))
        return f'fait {sauvegarde}'
    finally:
        base.close()


def main(arguments):
    if len(arguments) != 3 or arguments[1] not in ('--vers', '--retour') or '@' not in arguments[2]:
        print('usage : compte-fondateur.py <webui.db> --vers <adresse> | --retour <adresse>', file=sys.stderr)
        return 2
    chemin, sens, adresse = arguments[0], arguments[1], arguments[2].strip().lower()
    if sens == '--vers':
        print(renommer(chemin, ADRESSE_SANS_COMPTE, adresse))
    else:
        print(renommer(chemin, adresse, ADRESSE_SANS_COMPTE))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
