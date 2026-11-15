package fr.aumatly.app

/**
 * Un appareil relié de l'équipe, destinataire possible d'un transfert d'appel (liste de /api/appels/appareils).
 * `lastUsed` : date de dernière utilisation au format ISO, vide si l'appareil n'a jamais servi.
 */
data class DeviceInfo(val id: Int, val label: String, val lastUsed: String = "")
