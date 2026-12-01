// redm loading screen
// Author: joy

let audio = null;
let isMuted = false;
let currentVolume = (typeof Config !== 'undefined' && Config.defaultVolume !== undefined) ? Config.defaultVolume : 50;

// =========================================================
// Initialization
// =========================================================
$(document).ready(function () {
    initAudio();
    initControls();
    initSlideshow();
    initLoadingListeners();
});

// =========================================================
// Slideshow Handling (All 22 Images Crossfade & Zoom)
// =========================================================
const slides = [];
for (let i = 1; i <= 22; i++) {
    slides.push(`assets/img/slide_${i}.jpg`);
}

let currentSlideIdx = 0;
let isLayerA = true;

function initSlideshow() {
    const interval = (typeof Config !== 'undefined' && Config.slideInterval) ? Config.slideInterval : 5500;

    // Set first slide
    $('#slideA').css('background-image', `url('${slides[0]}')`).addClass('active');

    setInterval(function () {
        currentSlideIdx = (currentSlideIdx + 1) % slides.length;
        const nextImg = slides[currentSlideIdx];

        const incoming = isLayerA ? $('#slideB') : $('#slideA');
        const outgoing = isLayerA ? $('#slideA') : $('#slideB');

        // Reset incoming layer while invisible
        incoming.css({
            'transition': 'none',
            'transform': 'scale(1.0)',
            'background-image': `url('${nextImg}')`
        });

        // Trigger reflow to restart transition
        incoming[0].offsetHeight;

        // Animate incoming in with Ken Burns zoom, and fade out outgoing
        incoming.css('transition', 'opacity 1.6s ease-in-out, transform 6.5s ease-out');
        incoming.addClass('active');
        outgoing.removeClass('active');

        isLayerA = !isLayerA;
    }, interval);
}

// =========================================================
// Audio Handling
// =========================================================
function initAudio() {
    const audioSrc = (typeof Config !== 'undefined' && Config.audioFile) ? Config.audioFile : 'audio.mp3';

    // Create audio element
    $('body').append(`<audio id="audioPlayer" src="${audioSrc}" loop preload="auto"></audio>`);
    audio = document.getElementById('audioPlayer');

    // Retrieve saved user preferences
    const storedVolume = localStorage.getItem('redm_volume');
    const storedMuted = localStorage.getItem('redm_muted');

    if (storedVolume !== null) {
        currentVolume = parseInt(storedVolume, 10);
    }
    if (storedMuted === 'true') {
        isMuted = true;
    }

    // Apply initial volume & mute
    setVolume(currentVolume, false);
    updateMuteUI();

    if (audio) {
        audio.volume = currentVolume / 100;
        audio.muted = isMuted;

        // Safe autoplay with interaction unlock fallback
        const playPromise = audio.play();
        if (playPromise !== undefined) {
            playPromise.catch(function (error) {
                console.log("[redm loading screen] Autoplay waiting for user interaction:", error);
                const unlockAudio = function () {
                    if (audio && audio.paused) {
                        audio.play().catch(function () {});
                    }
                    window.removeEventListener('click', unlockAudio);
                    window.removeEventListener('keydown', unlockAudio);
                };
                window.addEventListener('click', unlockAudio, { once: true });
                window.addEventListener('keydown', unlockAudio, { once: true });
            });
        }
    }
}

// =========================================================
// Volume & Mute Controls
// =========================================================
function initControls() {
    $('#volSlider').val(currentVolume);
    $('#volLabel').text(currentVolume + '%');
    updateSliderTrack(currentVolume);
    updateMuteUI();
}

function updateSliderTrack(val) {
    const slider = document.getElementById('volSlider');
    if (slider) {
        slider.style.background = `linear-gradient(to right, #a7a8ac 0%, #a7a8ac ${val}%, rgba(200, 200, 200, 0.22) ${val}%, rgba(200, 200, 200, 0.22) 100%)`;
    }
}

function setVolume(val, save = true) {
    val = parseInt(val, 10);
    if (isNaN(val)) val = 50;
    val = Math.max(0, Math.min(100, val));
    currentVolume = val;

    if (audio) {
        audio.volume = val / 100;
    }

    $('#volSlider').val(val);
    $('#volLabel').text(val + '%');
    updateSliderTrack(val);

    // If volume is raised from 0 while muted, unmute
    if (val > 0 && isMuted) {
        isMuted = false;
        if (audio) audio.muted = false;
        localStorage.setItem('redm_muted', 'false');
        updateMuteUI();
    } else if (val === 0 && !isMuted) {
        isMuted = true;
        if (audio) audio.muted = true;
        localStorage.setItem('redm_muted', 'true');
        updateMuteUI();
    }

    if (save) {
        localStorage.setItem('redm_volume', val);
    }
}

function toggleMute() {
    isMuted = !isMuted;
    localStorage.setItem('redm_muted', isMuted);

    if (audio) {
        audio.muted = isMuted;
    }

    // If unmuting when volume is 0, reset to default 50%
    if (!isMuted && currentVolume === 0) {
        setVolume(50);
    } else {
        updateMuteUI();
    }
}

function updateMuteUI() {
    const muteBtn = $('#muteBtn');
    const iconUnmuted = $('#iconUnmuted');
    const iconMuted = $('#iconMuted');

    if (isMuted) {
        muteBtn.addClass('muted');
        iconUnmuted.hide();
        iconMuted.show();
    } else {
        muteBtn.removeClass('muted');
        iconUnmuted.show();
        iconMuted.hide();
    }
}

// =========================================================
// Loading UI & RedM NUI Message Listeners
// =========================================================
function updateProgress(targetPercent) {
    targetPercent = Math.min(100, Math.max(0, parseInt(targetPercent, 10)));
    $('#loadingLine').css('width', targetPercent + '%');
    $('#loadingHorse').css({
        left: targetPercent + '%',
        transform: 'translateX(-' + targetPercent + '%)'
    });
}

function initLoadingListeners() {
    window.addEventListener('message', function (e) {
        if (!e.data) return;

        // Standard RedM/FiveM loading fraction event
        if (e.data.eventName === 'loadProgress') {
            const num = Math.round(e.data.loadFraction * 100);
            updateProgress(num);
        }
    });
}

// Global legacy helper for manual calls
function loading(num) {
    updateProgress(num);
}
