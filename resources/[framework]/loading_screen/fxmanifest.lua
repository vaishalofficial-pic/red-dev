fx_version 'cerulean'
game 'rdr3'

rdr3_warning 'I acknowledge that this is a prerelease build of RedM, and I am aware my resources *will* become incompatible once RedM ships.'

lua54 'yes'

author 'joy'
description 'redm loading screen'
version '1.0'

loadscreen_manual_shutdown 'yes'
loadscreen 'html/index.html'
loadscreen_cursor 'yes'

client_script 'client.lua'

files {
    'html/audio.mp3',
    'html/index.html',
    'html/config.js',
    'html/assets/js/**',
    'html/assets/css/**',
    'html/assets/img/**'
}
