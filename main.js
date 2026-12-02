// Satellite Finder: type a place and a satellite's NORAD number, and see
// the next three times that satellite will be visible from there.
//
// Two APIs:
//  1. Open-Meteo geocoding turns the place name into a latitude and
//     longitude. (The assignment used Mapbox, which needs a private key
//     that every visitor had to paste in; Open-Meteo needs none.)
//  2. The Satellite Passes API (it moved from satellites.fly.dev to
//     sat.terrestre.ar) returns the next visible passes over that spot.

const placeInput = document.querySelector('#address');
const noradInput = document.querySelector('#norad');
const searchForm = document.querySelector('#search-form');
const newSearchButton = document.querySelector('#new-search');
const message = document.querySelector('#message');
const querySections = document.querySelectorAll('.query-section');
const resultsSection = document.querySelector('#results');
const resultsSummary = document.querySelector('#results-summary');
const resultsList = document.querySelector('#results-list');

const PASS_COUNT = 3;

// Compass directions from the API ("SW") in words
const DIRECTIONS = {
    N: 'north', NE: 'northeast', E: 'east', SE: 'southeast',
    S: 'south', SW: 'southwest', W: 'west', NW: 'northwest',
};

// Seconds -> "4:32" (minutes:seconds)
function minutesAndSeconds(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.round(totalSeconds % 60);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

// A moment as the visitor's own local date and time, plus UTC
function describeTime(timestamp) {
    const date = new Date(timestamp * 1000);
    const local = date.toLocaleString([], { dateStyle: 'full', timeStyle: 'short' });
    const utc = date.toISOString().slice(11, 19);
    return `${local} (${utc} UTC)`;
}

function direction(point) {
    return DIRECTIONS[point.az_octant] || point.az_octant;
}

function showQuery() {
    resultsSection.hidden = true;
    for (const element of querySections) {
        element.hidden = false;
    }
}

function showResults() {
    for (const element of querySections) {
        element.hidden = true;
    }
    resultsSection.hidden = false;
}

// One pass, in plain words
function createPassResult(pass, number) {
    const box = document.createElement('div');
    box.className = 'results-inner';

    const heading = document.createElement('h3');
    heading.className = 'headers';
    heading.innerText = `Pass ${number}`;

    const when = document.createElement('p');
    when.innerHTML = 'Comes into view: <span class="inner-text"></span>';
    when.querySelector('span').innerText = describeTime(pass.rise.utc_timestamp);

    const path = document.createElement('p');
    path.innerText =
        `Look toward the ${direction(pass.rise)}, about ${Math.round(pass.rise.alt)}° above the horizon. ` +
        `It climbs to ${Math.round(pass.culmination.alt)}° in the ${direction(pass.culmination)}, ` +
        `then sets in the ${direction(pass.set)}.`;

    // The visible time is just set minus rise. (This used to subtract
    // clock times like "23:58:10" from "00:02:40", which went negative
    // for a pass that crossed midnight.)
    const duration = document.createElement('p');
    duration.innerHTML = 'Visible for: <span class="inner-text"></span> (minutes:seconds)';
    duration.querySelector('span').innerText =
        minutesAndSeconds(pass.set.utc_timestamp - pass.rise.utc_timestamp);

    box.append(heading, when, path, duration);
    return box;
}

function search(event) {
    event.preventDefault();
    const place = placeInput.value.trim();
    const norad = noradInput.value.trim();
    if (place === '' || !/^\d+$/.test(norad)) {
        message.innerText = 'Please enter a place and a NORAD number (digits only, like 25544).';
        return;
    }
    message.innerText = 'Searching...';

    // Step 1: place name -> latitude and longitude
    const placeURL = `https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(place)}`;

    fetch(placeURL)
        .then((res) => res.json())
        .then((places) => {
            if (!places.results || places.results.length === 0) {
                throw new Error(`Couldn't find a place called "${place}". Try a nearby city?`);
            }
            const found = places.results[0];
            // Step 2: the next visible passes over that spot
            const passesURL = `https://sat.terrestre.ar/passes/${norad}?lat=${found.latitude}&lon=${found.longitude}&limit=${PASS_COUNT}&days=15&visible_only=true`;
            return fetch(passesURL)
                .then((res) => {
                    // The API answers 400 ("TLE not found") for a NORAD
                    // number it doesn't know. Any other failure (busy,
                    // down) falls through to the general message below.
                    if (res.status === 400 || res.status === 404) {
                        throw new Error(`No satellite found with NORAD number ${norad}.`);
                    }
                    if (!res.ok) {
                        throw new Error(`Satellite service error ${res.status}`);
                    }
                    return res.json();
                })
                .then((passes) => ({ found, passes }));
        })
        .then(({ found, passes }) => {
            const placeName = [found.name, found.admin1, found.country].filter(Boolean).join(', ');
            resultsList.innerHTML = '';
            if (passes.length === 0) {
                resultsSummary.innerText =
                    `Satellite #${norad} won't be visible from ${placeName} in the next 15 days.`;
            } else {
                resultsSummary.innerText =
                    `The next ${passes.length === 1 ? 'time' : passes.length + ' times'} satellite #${norad} ` +
                    `will be visible from ${placeName}. Times are in your own time zone.`;
                passes.forEach((pass, index) => resultsList.appendChild(createPassResult(pass, index + 1)));
            }
            message.innerText = '';
            showResults();
        })
        .catch((error) => {
            message.innerText = error.message.startsWith('Couldn') || error.message.startsWith('No satellite')
                ? error.message
                : 'One of the services didn\'t answer. Please try again.';
        });
}

searchForm.addEventListener('submit', search);

newSearchButton.addEventListener('click', function () {
    placeInput.value = '';
    noradInput.value = '';
    showQuery();
    placeInput.focus();
});
