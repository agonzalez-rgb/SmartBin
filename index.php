<?php
// index.php

// Lógica de detección de dispositivo simple
function isMobile() {
    return preg_match("/(android|avantgo|blackberry|bolt|boost|cricket|docomo|fone|hiptop|mini|mobi|palm|phone|pie|tablet|up\.browser|up\.link|webos|wos)/i", $_SERVER["HTTP_USER_AGENT"]);
}

if (isMobile()) {
    // Si es un dispositivo móvil, carga la interfaz móvil
    include_once("mobile.html");
} else {
    // Si no, carga la interfaz de escritorio ("Normal")
    include_once("desktop.html");
}
?>
