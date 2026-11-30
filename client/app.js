/**
 * droidtv-remote Vue Application
 * Uses HTTP requests instead of WebSockets for reliability
 */

const { createApp, ref, computed, nextTick, onMounted, onUnmounted } = Vue;

// Curated Android TV launch targets. Device/region variants remain editable.
// Prefer direct publisher/Google Play artwork or upstream project assets; retain Material fallbacks.
const launcherPresets = [
    ["Apple TV","com.apple.atve.androidtv.appletv","mdi-apple","https://www.gstatic.com/marketing-cms/assets/images/f6/d5/d1d5c7774fa494396fef7d9e0e13/apple-tv-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["BBC iPlayer","bbc.iplayer.android","mdi-television-play","https://lh3.googleusercontent.com/UsPi774Zwnm4bndnjG9DKk49WxVVLJKx6VkIKE5NtSAJlshRx-uLwe3JQRPgc3oWIVDkXfPz97pDNNj5l4OiE-p5OjCBbw1X7p_D"],
    ["Crunchyroll","com.crunchyroll.crunchyroid","mdi-animation-play","https://d1oxlq5h9kq8q5.cloudfront.net/tvstore/contents/3202302030097/icon_198x198_20240729082452564.png"],
    ["DAZN","com.dazn","mdi-basketball","https://lh3.googleusercontent.com/gvLOaWTy9SCBBEGSYzigYii2LNaNyjLWJ1yULN5ct2-x9QMIGqBVVGNNwpc1d38GibfqKxA2BtoHflTdndJPVEkhjRzX0j6lEqg"],
    ["Discovery+","com.discovery.discoveryplus.androidtv","mdi-television-play","https://lh3.googleusercontent.com/rQc5Dvw4hsoMfUg3nFrbqXsrN89wqYPLbdS1axCVQ9qwxJDDsI-LKZ6Mir2Jt1JuWIGohdZWOOv_NqD7PC9pb0p9E_lY0eYxSb8=rw"],
    ["Disney+","com.disney.disneyplus","mdi-movie-open","https://www.gstatic.com/marketing-cms/assets/images/e9/9d/5437b74f40fb8e567e2a176ebbe7/disney-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Downloader","com.esaba.downloader","mdi-download","https://i0.wp.com/www.aftvnews.com/wp-content/uploads/2024/08/Downloader-app-icon-logo-for-Amzon-Fire-TV-Google-Android-TV-Tablets-and-Phones.png?quality=100&resize=646,363&ssl=1"],
    ["DroidTV Companion","io.github.vm75.droidtv.companion","mdi-remote-tv","https://raw.githubusercontent.com/vm75/droidtv-remote/main/companion/app/src/main/res/drawable-nodpi/project_logo.png"],
    ["Emby","tv.emby.embyatv","mdi-play-circle","https://lh3.googleusercontent.com/koBnEBd5N-M6uc-IzthMHeY3lTMQm9RMQkLbL_FwI8o1kNabeEK6QVY7cI1mnAUlL4ynKjaNodSdp-6Oy6H0yQBoUGuznscYOQE"],
    ["ESPN","com.espn.score_center","mdi-basketball","https://lh3.googleusercontent.com/NcVvzKs17nZHctRmxOwa5cMH6syIaxCDEkt1j-y4tmBYrMtyxZWPDYUvDlWc0XSWN6LNsW6ghI9vzDc2cDM963Q7zLubwC9RJTQ"],
    ["Fandango at Home","com.vudu.air.DownloaderTablet","mdi-movie-open","https://lh3.googleusercontent.com/qi6UWCzK2p103jzYIJOIEJHxnutwUHO1UbBFL7rBAPViK5E0o4fVbhTQZCf5qupu3f94JhojbkoQCi3Fe8j8W-6q5aq0XYiHMZQ=rw"],
    ["Fubo","tv.fubo.mobile","mdi-television-play","https://www.gstatic.com/marketing-cms/assets/images/24/4b/6b8ac9344aaaad70ea32eff50d2e/fubotv.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Google Play Store","com.android.vending","mdi-google-play","https://www.gstatic.com/marketing-cms/assets/images/56/74/4e0c6e074e64a7504d7849c1282b/google-play-2x.png=s64-fcrop64=1,00000000ffffffff-rw"],
    ["Google TV Live","droidtv://launch?id=com.google.android.apps.tv.launcherx&data=https%3A%2F%2Ftv.google.com%2Fdestination%2Flive&install=none","mdi-television-guide"],
    ["HBO Max","com.wbd.stream","mdi-movie-open","https://www.gstatic.com/marketing-cms/assets/images/c2/c5/9eb23b9f43d78250ed9f8114cb2c/max1.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Haystack News","com.haystack.android","mdi-newspaper","https://www.gstatic.com/marketing-cms/assets/images/95/32/4791e4a6466a853ecea6ec28c483/haystacktv.webp=n-w320-h180-fcrop64=1,00000000ffffffff-rw"],
    ["Hulu","com.hulu.livingroomplus","mdi-television-play","https://www.gstatic.com/marketing-cms/assets/images/91/fe/c92077a345549a1c1166f7f869c9/hulu-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Jellyfin","org.jellyfin.androidtv","mdi-play-circle","https://raw.githubusercontent.com/jellyfin/jellyfin-androidtv/master/fastlane/metadata/android/en-US/images/icon.png"],
    ["Kodi","org.xbmc.kodi","mdi-kodi","https://raw.githubusercontent.com/xbmc/xbmc/master/tools/android/packaging/media/mipmap-xhdpi/banner.png"],
    ["MLB","com.bamnetworks.mobile.android.gameday","mdi-baseball"],
    ["NBA","com.nbaimd.gametime.nba2011","mdi-basketball","https://www.gstatic.com/marketing-cms/assets/images/4b/d2/943a17c34eb1a33b9b00564434f2/nba.webp=n-w1280-h720-fcrop64=1,00000000ffffffff-rw"],
    ["Netflix","com.netflix.ninja","mdi-netflix","https://www.gstatic.com/marketing-cms/assets/images/3f/50/5bd5acfb41a19e578dce985e5328/netflix-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["NFL","com.gotv.nflgamecenter.us.lite","mdi-football","https://www.gstatic.com/marketing-cms/assets/images/5c/25/e8eb666744c39ae9a2f0bea28f04/nfl.webp=n-w320-h180-fcrop64=1,00000000ffffffff-rw"],
    ["Paramount+","com.cbs.ott","mdi-movie-open","https://www.gstatic.com/marketing-cms/assets/images/14/5f/a697fd444f5982517837061d5080/paramount-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Peacock","com.peacocktv.peacockandroid","mdi-television-play","https://www.gstatic.com/marketing-cms/assets/images/b1/03/d1be5b8541afbbbbfbb593729072/peacock-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Philo","com.philo.philo.google","mdi-television-play","https://www.gstatic.com/marketing-cms/assets/images/8c/36/80fc1a92488c914e2079b097b687/philo.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Plex","com.plexapp.android","mdi-plex","https://d1oxlq5h9kq8q5.cloudfront.net/tvstore/contents/3201512006963/icon_198x198_20220526120536805.png"],
    ["Pluto TV","tv.pluto.android","mdi-television-play","https://www.gstatic.com/marketing-cms/assets/images/25/e0/29273cca484f96c67e749722eb3e/plutotv-2.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Prime Video","com.amazon.amazonvideo.livingroom","mdi-movie-open","https://www.gstatic.com/marketing-cms/assets/images/af/a4/71d4057b4002b8932903483f0020/prime-video-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Rakuten Viki","com.viki.android","mdi-television-play","https://lh3.googleusercontent.com/tEjOFT7arZJc8NYl4Praox-8214sBQhP1_RyCy_6l98YX41kJm8QXWnXUDQ0BhsWoBYsvnk3mRWQAbW2-DFyfMKOYrGlg1IWJEtByg"],
    ["Send Files to TV","com.yablio.sendfilestotv","mdi-file-send","https://lh3.googleusercontent.com/Mb1wATugQSwF8yobWIm5C5nyFu9TG8JiFzvc9zJCs1jzyK2mR61W3eGn2uih7cHZ0tj7O1iTbciQxAPRcOKaci9cBwSVmvkNAxZ5"],
    ["Sling TV","com.sling","mdi-television-play","https://www.gstatic.com/marketing-cms/assets/images/dd/cc/bbf994164161957de747078be055/sling.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["SmartTube","org.smarttube.stable","mdi-youtube","https://raw.githubusercontent.com/yuliskov/SmartTube/master/images/app_icon_downscaled.png"],
    ["Spotify","com.spotify.tv.android","mdi-spotify","https://www.gstatic.com/marketing-cms/assets/images/2b/84/540066c748a59c2c0b115799943a/spotify-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["Steam Link","com.valvesoftware.steamlink","mdi-steam","https://lh3.googleusercontent.com/Ti-T96wPbCVtLzkdh8yuiqTX_9BsHiQO0GtpWFynGMkBom2SPv5bI_QgaNTortSPyi9UhAT06Wgmjgv5qnHLM-U-yijr12hbqVZo"],
    ["Stremio","com.stremio.one","mdi-play-circle","https://d1oxlq5h9kq8q5.cloudfront.net/tvstore/contents/3202306031311/icon_198x198_20230608020926368.png"],
    ["Tubi","com.tubitv","mdi-television-play","https://d1oxlq5h9kq8q5.cloudfront.net/tvstore/contents/3201504001965/icon_198x198_20240325061652171.png"],
    ["Tubular","org.polymorphicshade.tubular","mdi-youtube","https://raw.githubusercontent.com/polymorphicshade/Tubular/master/fastlane/metadata/android/en-US/images/icon.png"],
    ["TuneIn","tunein.player","mdi-radio","https://lh3.googleusercontent.com/sGb5ApHMwqQ46UwIiZcAhEHCDcMrO6hKBCtGxO9d51z8-q8WUUBAv5WrFoY_Mk4kjSt53aA3WXF8jJYMIPR0JlbRNDaxuMparEP8"],
    ["Twitch","tv.twitch.android.app","mdi-twitch","https://www.gstatic.com/marketing-cms/assets/images/8e/bf/8df4f67d4d86b004ed585dafaa00/twitch.webp=n-w1280-h720-fcrop64=1,00000000ffffffff-rw"],
    ["VLC","org.videolan.vlc","mdi-vlc","https://raw.githubusercontent.com/videolan/vlc-android/master/application/resources/assets/images/svg/play_console_icon.png"],
    ["YouTube","com.google.android.youtube.tv","mdi-youtube","https://www.gstatic.com/marketing-cms/assets/images/bd/ed/43f34a3d4450b51b0eec8edc90b8/youtube-2x.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["YouTube Kids","com.google.android.youtube.tvkids","mdi-youtube","https://lh3.googleusercontent.com/Svukz7WBCj6RQm2OPsD8VmP4HI3CQbKW-tS8ZQwb4kx2s5iIWIjZBaU4IlcqqM15XvOEywdZx2orEWzUMjv3sZp3Yf6YUMOkZgnZ=rw"],
    ["YouTube Music","com.google.android.youtube.tvmusic","mdi-music-circle","https://lh3.googleusercontent.com/MKzt97x0XZU4v1F6riI1nERx04JpOKd6eKWBztDqHAGrylM8B_vo2-WcAJiU69paHBZxxcqnXZHFuezT8WmL7sL28XFkLWqwDz6Y"],
    ["YouTube TV","com.google.android.youtube.tvunplugged","mdi-youtube-tv","https://www.gstatic.com/marketing-cms/assets/images/72/c9/170d3c04468696269ba9cc79aff7/youtubetv.webp=n-w416-h234-fcrop64=1,00000000ffffffff-rw"],
    ["ZEE5","com.graymatrix.did","mdi-television-play","https://lh3.googleusercontent.com/2LWb6iOPpGZIC4AIhcgC_ukymZpMIPTmUyEfFWSQekroSvB5xCHBZsnmddLgTNjH3ezIi17JpragZr2XiCeTKF6YJH-YT7JdyEi8DA"]
].map(([name, package_id, icon_class, icon_url = '']) => ({ name, package_id, icon_class, icon_url }));

createApp({
    setup() {
        // Reactive state
        const connectionStatus = ref(false);
        const connecting = ref(false);
        const tvs = ref([]);
        const selectedTvId = ref('');
        const showTvMenu = ref(false);
        const showAddTvModal = ref(false);
        const newTvName = ref('');
        const newTvHost = ref('');
        const addingTv = ref(false);
        const showPairingModal = ref(false);
        const pairingCode = ref('');
        const pairingInProgress = ref(false);
        const apps = ref([]);
        const tvName = ref('Android TV');
        const version = ref('');
        const errorMessage = ref('');
        const keyboardText = ref('');
        const keyboardInput = ref(null);
        const lastSentText = ref('');
        const deferredPrompt = ref(null);
        const showInstallButton = ref(false);
        const updateAvailable = ref(false);
        const showPwaHelp = ref(false);
        const pwaHelpMessage = ref('');
        const autoEnter = ref(true);
        const currentView = ref('remote');
        const allApps = ref([]);
        const adminURL = ref('');
        const adminStatus = ref('');
        const savingAdmin = ref(false);
        const companionBusy = ref('');
        const configuredTvId = ref('');
        // Only store unsaved changes; clean TVs always use the latest server order.
        const tvAppDrafts = ref({});
        const sameAppIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
        const savedTvAppIds = (tvId) => {
            const tv = tvs.value.find(item => item.id === tvId);
            return tv ? (tv.app_ids || []) : [];
        };
        const configuredAppIds = computed({
            get: () => {
                const id = configuredTvId.value;
                return tvAppDrafts.value[id] || savedTvAppIds(id);
            },
            set: (ids) => {
                const id = configuredTvId.value;
                if (!id) return;
                const drafts = { ...tvAppDrafts.value };
                if (sameAppIds(ids, savedTvAppIds(id))) delete drafts[id];
                else drafts[id] = [...ids];
                tvAppDrafts.value = drafts;
            }
        });
        const tvAppsDirty = computed(() => !sameAppIds(configuredAppIds.value, savedTvAppIds(configuredTvId.value)));
        const pendingTvCount = computed(() => Object.keys(tvAppDrafts.value).filter(id =>
            !sameAppIds(tvAppDrafts.value[id], savedTvAppIds(id))).length);
        const savingTvApps = ref(false);
        const showAppModal = ref(false);
        const editingAppId = ref('');
        const appFormName = ref('');
        const appFormPackageId = ref('');
        const appFormCompanion = ref(false);
        const appFormInstallURL = ref('');
        const appFormIconClass = ref('');
        const appFormIconURL = ref('');
        const appPreset = ref('custom');
        const failedIcons = ref({});
        const isWebIcon = value => /^https?:\/\//i.test(value || '');
        const materialIcon = app => app.icon_class || (/^mdi-/.test(app.icon || '') ? app.icon : '');
        const iconImage = app => {
            const candidates = [
                app.has_uploaded_icon ? app.icon : '',
                app.icon_url || (isWebIcon(app.icon) ? app.icon : ''),
                !app.has_uploaded_icon && /^icons\//.test(app.icon || '') ? app.icon : ''
            ];
            return candidates.find(src => src && !failedIcons.value[src]) || '';
        };
        const iconFailed = (app, event) => {
            const src = event.target.getAttribute('src');
            if (src && iconImage(app) === src) {
                failedIcons.value = { ...failedIcons.value, [src]: true };
            }
        };
        const simpleLaunchTarget = value => {
            try {
                const target = new URL(value);
                if (target.protocol === 'droidtv:' && target.host === 'launch' &&
                    target.searchParams.has('id') && !target.searchParams.has('activity') && !target.searchParams.has('data')) {
                    return target.searchParams.get('id');
                }
            } catch (error) {
                // Plain package ID.
            }
            return value;
        };
        const availablePresets = computed(() => launcherPresets.filter(preset =>
            !allApps.value.some(app => simpleLaunchTarget(app.package_id) === preset.package_id)));

        const appIconFile = ref(null);
        const editingAppHasUploadedIcon = ref(false);
        const removeAppIcon = ref(false);
        const savingApp = ref(false);
        // Cookie helpers to avoid collisions on subpaths
        const getCookiePath = () => {
            let path = window.location.pathname;
            if (path.split('/').pop().includes('.')) {
                path = path.substring(0, path.lastIndexOf('/'));
            }
            return path.endsWith('/') ? path : path + '/';
        };

        const setCookie = (name, value, days = 365) => {
            const d = new Date();
            d.setTime(d.getTime() + (days * 24 * 60 * 60 * 1000));
            const expires = "expires=" + d.toUTCString();
            const path = getCookiePath();
            document.cookie = name + "=" + value + ";" + expires + ";path=" + path + ";SameSite=Lax";
        };

        const getCookie = (name) => {
            const nameEQ = name + "=";
            const ca = document.cookie.split(';');
            for (let i = 0; i < ca.length; i++) {
                let c = ca[i];
                while (c.charAt(0) == ' ') c = c.substring(1, c.length);
                if (c.indexOf(nameEQ) == 0) return c.substring(nameEQ.length, c.length);
            }
            return null;
        };

        const selectedTv = computed(() =>
            tvs.value.find(tv => tv.id === selectedTvId.value) || null
        );
        const connectionIcon = computed(() => {
            if (connectionStatus.value) return 'mdi-television-classic';
            if (connecting.value || pairingInProgress.value) return 'mdi-loading mdi-spin';
            return 'mdi-television-off';
        });
        const connectionIconClass = computed(() => {
            if (connectionStatus.value) return 'text-green-400';
            if (connecting.value || pairingInProgress.value) return 'text-orange-400';
            return 'text-gray-400';
        });
        const connectionLabel = computed(() => {
            if (connectionStatus.value) return 'Connected';
            if (pairingInProgress.value) return 'Pairing';
            if (connecting.value) return 'Connecting';
            return 'Disconnected';
        });
        const tvStorageKey = `droidtvRemote:selectedTv:${getCookiePath()}`;
        const getStoredTvId = () => {
            try {
                return window.localStorage.getItem(tvStorageKey) || '';
            } catch (error) {
                return '';
            }
        };
        const rememberSelectedTv = (tvId) => {
            try {
                if (tvId) {
                    window.localStorage.setItem(tvStorageKey, tvId);
                } else {
                    window.localStorage.removeItem(tvStorageKey);
                }
            } catch (error) {
                console.warn('Unable to remember selected TV:', error);
            }
        };

        // Initialize mute state from cookies (better than localStorage for subfolder scoping)
        const isMuted = ref(getCookie('tvMuted') === 'true');

        let statusCheckInterval = null;
        let statusPollDelay = 0;
        let serverWasUnavailable = false;
        const setStatusPolling = (delay) => {
            if (statusCheckInterval && statusPollDelay === delay) return;
            if (statusCheckInterval) clearInterval(statusCheckInterval);
            statusPollDelay = delay;
            statusCheckInterval = setInterval(checkStatus, delay);
        };

        /**
         * Refresh the managed TV list and restore this client's selection.
         */
        const refreshTvs = async () => {
            const response = await fetch('api/tvs');
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || 'Failed to load TVs');
            }
            tvs.value = data.tvs || [];
            const currentExists = tvs.value.some(tv => tv.id === selectedTvId.value);
            const storedTvId = getStoredTvId();
            const storedExists = tvs.value.some(tv => tv.id === storedTvId);
            if (!currentExists) {
                selectedTvId.value = storedExists ? storedTvId : (tvs.value[0] ? tvs.value[0].id : '');
            }
            rememberSelectedTv(selectedTvId.value);
            tvName.value = selectedTv.value ? selectedTv.value.name : 'No TV selected';
            const configuredTvExists = tvs.value.some(tv => tv.id === configuredTvId.value);
            if (!configuredTvExists) {
                configuredTvId.value = selectedTvId.value || (tvs.value[0] ? tvs.value[0].id : '');
            }
            const drafts = {};
            for (const tv of tvs.value) {
                const draft = tvAppDrafts.value[tv.id];
                if (draft && !sameAppIds(draft, tv.app_ids || [])) drafts[tv.id] = draft;
            }
            tvAppDrafts.value = drafts;
        };

        /**
         * Check connection status for the selected TV.
         */
        const checkStatus = async () => {
            if (!selectedTvId.value) {
                connectionStatus.value = false;
                connecting.value = false;
                pairingInProgress.value = false;
                tvName.value = 'No TV selected';
                return;
            }
            try {
                const response = await fetch(`api/status?tv_id=${encodeURIComponent(selectedTvId.value)}`);
                const data = await response.json();
                const reconnectAfterServerRestart = serverWasUnavailable &&
                    !data.connected && !data.connecting && !data.pairing_in_progress;
                serverWasUnavailable = false;
                connectionStatus.value = Boolean(data.connected);
                connecting.value = Boolean(data.connecting);
                pairingInProgress.value = Boolean(data.pairing_in_progress);
                tvName.value = data.tv_name || (selectedTv.value ? selectedTv.value.name : 'Android TV');
                apps.value = data.apps || [];
                version.value = data.version || version.value;

                const tv = tvs.value.find(item => item.id === selectedTvId.value);
                if (tv) {
                    tv.connected = connectionStatus.value;
                    tv.connecting = connecting.value;
                    tv.pairing_in_progress = pairingInProgress.value;
                }
                if (data.pairing_in_progress && !showPairingModal.value) {
                    showPairingModal.value = true;
                    pairingCode.value = '';
                }
                if (data.connected && showPairingModal.value) {
                    showPairingModal.value = false;
                    pairingCode.value = '';
                }
                setStatusPolling(
                    data.connecting || data.pairing_in_progress ? 500 : 2000
                );
                if (reconnectAfterServerRestart) connectToTV();
            } catch (error) {
                console.error('Error checking status:', error);
                connectionStatus.value = false;
                connecting.value = false;
                serverWasUnavailable = true;
            }
        };

        /**
         * Connect to the selected TV. Called automatically on open and change.
         */
        const connectToTV = async () => {
            if (!selectedTvId.value) {
                showAddTvModal.value = true;
                return;
            }
            connecting.value = true;
            try {
                const response = await fetch('api/connect', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tv_id: selectedTvId.value })
                });
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.error || 'Failed to connect');
                }
                setStatusPolling(500);
                await checkStatus();
            } catch (error) {
                console.error('Error connecting:', error);
                connecting.value = false;
                showError(error.message || 'Failed to connect to server');
            }
        };

        const selectTv = async (tvId) => {
            const changed = tvId !== selectedTvId.value;
            selectedTvId.value = tvId;
            rememberSelectedTv(tvId);
            showTvMenu.value = false;
            showPairingModal.value = false;
            connectionStatus.value = false;
            pairingInProgress.value = false;
            tvName.value = selectedTv.value ? selectedTv.value.name : 'Android TV';
            await checkStatus();
            if (changed || !connectionStatus.value) await connectToTV();
        };

        const toggleTvMenu = async () => {
            showTvMenu.value = !showTvMenu.value;
            if (showTvMenu.value) {
                try {
                    await refreshTvs();
                } catch (error) {
                    showError('Failed to refresh TV status');
                }
            }
        };

        const openAddTv = () => {
            showTvMenu.value = false;
            showAddTvModal.value = true;
        };

        const addTv = async () => {
            const name = newTvName.value.trim();
            const host = newTvHost.value.trim();
            if (!name || !host) {
                showError('Enter a name and IP address for the TV');
                return;
            }
            addingTv.value = true;
            try {
                const response = await fetch('api/tvs', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, host })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Failed to add TV');
                tvs.value.push(data.tv);
                newTvName.value = '';
                newTvHost.value = '';
                showAddTvModal.value = false;
                await selectTv(data.tv.id);
            } catch (error) {
                showError(error.message || 'Failed to add TV');
            } finally {
                addingTv.value = false;
            }
        };

        const forgetTv = async (tv) => {
            if (!window.confirm(`Forget ${tv.name}? You will need to pair with it again.`)) return;
            try {
                const response = await fetch(`api/tvs/${encodeURIComponent(tv.id)}`, {
                    method: 'DELETE'
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Failed to forget TV');
                const forgotSelectedTv = tv.id === selectedTvId.value;
                if (forgotSelectedTv) selectedTvId.value = '';
                await refreshTvs();
                if (forgotSelectedTv && selectedTvId.value) {
                    await checkStatus();
                    await connectToTV();
                }
            } catch (error) {
                showError(error.message || 'Failed to forget TV');
            }
        };

        const orderedTvApps = computed(() => {
            const enabledMap = new Map(allApps.value.map(app => [app.id, app]));
            const result = [];
            for (const id of configuredAppIds.value) {
                if (enabledMap.has(id)) {
                    result.push({ app: enabledMap.get(id), enabled: true });
                    enabledMap.delete(id);
                }
            }
            for (const app of [...allApps.value].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id))) {
                if (enabledMap.has(app.id)) {
                    result.push({ app, enabled: false });
                }
            }
            return result;
        });

        const loadApps = async () => {
            const response = await fetch('api/apps');
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to load app launchers');
            allApps.value = data.apps || [];
            const validIds = new Set(allApps.value.map(app => app.id));
            const drafts = {};
            for (const id of Object.keys(tvAppDrafts.value)) {
                const draft = tvAppDrafts.value[id].filter(appId => validIds.has(appId));
                if (!sameAppIds(draft, savedTvAppIds(id))) drafts[id] = draft;
            }
            tvAppDrafts.value = drafts;
        };

        const loadAdmin = async () => {
            try {
                const response = await fetch('api/admin/config');
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Could not load admin settings');
                adminURL.value = data.public_url || '';
            } catch (error) {
                adminStatus.value = error.message;
            }
        };

        const saveAdmin = async () => {
            savingAdmin.value = true;
            adminStatus.value = '';
            try {
                const response = await fetch('api/admin/config', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ public_url: adminURL.value.trim() })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Could not save URL');
                adminURL.value = data.public_url || '';
                adminStatus.value = 'Saved. The latest URL will be sent with the next companion request.';
            } catch (error) {
                adminStatus.value = error.message;
            } finally {
                savingAdmin.value = false;
            }
        };

        const downloadDiagnostics = async () => {
            if (!configuredTvId.value || companionBusy.value) return;
            companionBusy.value = 'diagnostics';
            adminStatus.value = 'Downloading diagnostics. First-time trust may require approval on the TV.';
            try {
                const response = await fetch('api/admin/companion', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tv_id: configuredTvId.value, mode: 'diagnostics' })
                });
                if (!response.ok) {
                    const data = await response.json();
                    throw new Error(data.error || 'Companion request failed');
                }
                const blob = await response.blob();
                const link = document.createElement('a');
                const objectURL = URL.createObjectURL(blob);
                link.href = objectURL;
                link.download = 'droidtv-diagnostics.json';
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
                adminStatus.value = 'Diagnostics downloaded.';
            } catch (error) {
                adminStatus.value = error.message;
            } finally {
                companionBusy.value = '';
            }
        };

        const launchCompanionAction = async (mode) => {
            if (!configuredTvId.value || companionBusy.value || savingAdmin.value) return;
            companionBusy.value = mode;
            const install = mode === 'apk';
            adminStatus.value = install ? 'Finding the latest published companion APK...' : 'Opening companion app...';
            try {
                const response = await fetch('api/admin/companion', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ tv_id: configuredTvId.value, mode })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Could not send companion request');
                adminStatus.value = install
                    ? 'APK URL sent to the TV. Follow its download and install prompts.'
                    : 'Companion launch request sent to the TV.';
            } catch (error) {
                adminStatus.value = error.message;
            } finally {
                companionBusy.value = '';
            }
        };

        const openLauncherView = async () => {
            currentView.value = 'apps';
            showTvMenu.value = false;
            configuredTvId.value = selectedTvId.value || (tvs.value[0] ? tvs.value[0].id : '');
            try {
                await Promise.all([loadApps(), refreshTvs(), loadAdmin()]);
            } catch (error) {
                showError(error.message || 'Failed to load app launchers');
            }
        };

        const openRemoteView = () => {
            currentView.value = 'remote';
            checkStatus();
        };

        const selectConfiguredTv = (tvId) => {
            if (savingTvApps.value || companionBusy.value) return;
            configuredTvId.value = tvId;
        };

        const toggleTvApp = (appId, checked) => {
            if (!configuredTvId.value || savingTvApps.value) return;
            const ids = configuredAppIds.value.filter(id => id !== appId);
            if (checked) ids.push(appId);
            configuredAppIds.value = ids;
        };

        const saveTvAppConfiguration = async () => {
            if (!configuredTvId.value || savingTvApps.value || !tvAppsDirty.value) return;
            const tvId = configuredTvId.value;
            const ids = [...configuredAppIds.value];
            savingTvApps.value = true;
            try {
                const response = await fetch(
                    `api/tvs/${encodeURIComponent(tvId)}/apps`,
                    {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ app_ids: ids })
                    }
                );
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Failed to save TV apps');
                const index = tvs.value.findIndex(tv => tv.id === data.tv.id);
                if (index !== -1) tvs.value[index] = data.tv;
                const draft = tvAppDrafts.value[tvId];
                if (draft && sameAppIds(draft, ids)) {
                    const drafts = { ...tvAppDrafts.value };
                    delete drafts[tvId];
                    tvAppDrafts.value = drafts;
                }
                if (tvId === selectedTvId.value) await checkStatus();
            } catch (error) {
                showError(error.message || 'Failed to save TV apps');
            } finally {
                savingTvApps.value = false;
            }
        };

        const resetAppForm = () => {
            editingAppId.value = '';
            appFormName.value = '';
            appFormPackageId.value = '';
            appFormCompanion.value = false;
            appFormInstallURL.value = '';
            appFormIconClass.value = '';
            appFormIconURL.value = '';
            appPreset.value = 'custom';
            appIconFile.value = null;
            editingAppHasUploadedIcon.value = false;
            removeAppIcon.value = false;
        };

        const openAddApp = () => {
            resetAppForm();
            showAppModal.value = true;
        };

        const chooseAppPreset = (target) => {
            resetAppForm();
            const preset = availablePresets.value.find(item => item.package_id === target);
            if (!preset) return;
            appPreset.value = target;
            appFormName.value = preset.name;
            appFormPackageId.value = preset.package_id;
            appFormIconClass.value = preset.icon_class;
            appFormIconURL.value = preset.icon_url;
        };

        const openEditApp = (app) => {
            editingAppId.value = app.id;
            appFormName.value = app.name;
            appFormPackageId.value = app.package_id;
            appFormCompanion.value = false;
            appFormInstallURL.value = '';
            try {
                const target = new URL(app.package_id);
                // Leave explicit activity/advanced URI configurations in the raw target field.
                if (target.protocol === 'droidtv:' && target.host === 'launch' &&
                    target.searchParams.has('id') && !target.searchParams.has('activity') && !target.searchParams.has('data')) {
                    appFormPackageId.value = target.searchParams.get('id');
                    appFormInstallURL.value = target.searchParams.get('install') || '';
                    appFormCompanion.value = true;
                }
            } catch (error) {
                // Ordinary package IDs are not URLs.
            }
            appFormIconClass.value = materialIcon(app);
            appFormIconURL.value = app.icon_url || (isWebIcon(app.icon) ? app.icon : '');
            appPreset.value = 'custom';
            appIconFile.value = null;
            editingAppHasUploadedIcon.value = Boolean(app.has_uploaded_icon);
            removeAppIcon.value = false;
            showAppModal.value = true;
        };

        const handleAppIconChange = (event) => {
            appIconFile.value = event.target.files && event.target.files[0] || null;
            if (appIconFile.value) removeAppIcon.value = false;
        };

        const saveApp = async () => {
            const name = appFormName.value.trim();
            let packageId = appFormPackageId.value.trim();
            if (!name || !packageId) {
                showError('Enter an app name and Android package ID');
                return;
            }
            if (appFormCompanion.value) {
                if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageId)) {
                    showError('Enter the exact installed Android package ID');
                    return;
                }
                const install = appFormInstallURL.value.trim();
                if (install && install !== 'none') {
                    try {
                        const target = new URL(install);
                        if (!((target.protocol === 'https:' && target.hostname && !target.username && !target.password) ||
                            (target.protocol === 'market:' && target.hostname === 'details' && target.searchParams.get('id')))) {
                            throw new Error('Invalid install URL');
                        }
                    } catch (error) {
                        showError('Use an HTTPS install URL, market://details?id=..., or none');
                        return;
                    }
                }
                packageId = 'droidtv://launch?id=' + encodeURIComponent(packageId) +
                    (install ? '&install=' + encodeURIComponent(install) : '');
            }
            savingApp.value = true;
            const formData = new FormData();
            formData.append('name', name);
            formData.append('package_id', packageId);
            formData.append('icon_class', appFormIconClass.value.trim());
            formData.append('icon_url', appFormIconURL.value.trim());
            if (appIconFile.value) formData.append('icon_file', appIconFile.value);
            if (removeAppIcon.value && !appIconFile.value) {
                formData.append('remove_icon', 'true');
            }
            const editing = Boolean(editingAppId.value);
            const url = editing
                ? `api/apps/${encodeURIComponent(editingAppId.value)}`
                : 'api/apps';
            try {
                const response = await fetch(url, {
                    method: editing ? 'PUT' : 'POST',
                    body: formData
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Failed to save app launcher');
                showAppModal.value = false;
                failedIcons.value = {};
                resetAppForm();
                await Promise.all([loadApps(), refreshTvs()]);
                if (selectedTvId.value) await checkStatus();
            } catch (error) {
                showError(error.message || 'Failed to save app launcher');
            } finally {
                savingApp.value = false;
            }
        };

        const deleteEditingApp = async () => {
            const app = allApps.value.find(item => item.id === editingAppId.value);
            if (!app || savingApp.value || !window.confirm(`Delete ${app.name} from every TV?`)) return;
            savingApp.value = true;
            try {
                const response = await fetch(`api/apps/${encodeURIComponent(app.id)}`, {
                    method: 'DELETE'
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Failed to delete app launcher');
                showAppModal.value = false;
                resetAppForm();
                // Remove deleted IDs from every pending TV selection before reloading.
                const drafts = {};
                for (const id of Object.keys(tvAppDrafts.value)) {
                    drafts[id] = tvAppDrafts.value[id].filter(appId => appId !== app.id);
                }
                tvAppDrafts.value = drafts;
                await Promise.all([loadApps(), refreshTvs()]);
                if (selectedTvId.value) await checkStatus();
            } catch (error) {
                showError(error.message || 'Failed to delete app launcher');
            } finally {
                savingApp.value = false;
            }
        };

        const moveTvAppUp = (appId) => {
            if (savingTvApps.value) return;
            const index = configuredAppIds.value.indexOf(appId);
            if (index <= 0) return;
            const items = [...configuredAppIds.value];
            const temp = items[index];
            items[index] = items[index - 1];
            items[index - 1] = temp;
            configuredAppIds.value = items;
        };

        const moveTvAppDown = (appId) => {
            if (savingTvApps.value) return;
            const index = configuredAppIds.value.indexOf(appId);
            if (index < 0 || index >= configuredAppIds.value.length - 1) return;
            const items = [...configuredAppIds.value];
            const temp = items[index];
            items[index] = items[index + 1];
            items[index + 1] = temp;
            configuredAppIds.value = items;
        };

        /**
         * Send key press to Android TV
         */
        const sendKey = async (keyCode) => {
            if (!connectionStatus.value) {
                showError('Not connected to TV');
                return;
            }

            // Track mute state
            if (keyCode === 'KEYCODE_VOLUME_MUTE') {
                isMuted.value = !isMuted.value;
                setCookie('tvMuted', isMuted.value.toString());
                console.log('Mute state:', isMuted.value);
            }

            // Special handling for HOME button to prevent unmute side-effect
            if (keyCode === 'KEYCODE_HOME') {
                const wasMuted = isMuted.value;
                console.log('Sending HOME' + (wasMuted ? ' with mute restoration' : ''));
                try {
                    // Send HOME
                    const homeResponse = await fetch('api/send_key', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ key: 'KEYCODE_HOME', tv_id: selectedTvId.value })
                    });

                    if (!homeResponse.ok) {
                        const data = await homeResponse.json();
                        showError(data.error || 'Failed to send key');
                        return;
                    }

                    // Always restore mute if it was muted
                    if (wasMuted) {
                        // Wait a bit for home to process
                        await new Promise(resolve => setTimeout(resolve, 400));

                        // Restore mute state
                        await fetch('api/send_key', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ key: 'KEYCODE_VOLUME_MUTE', tv_id: selectedTvId.value })
                        });
                        console.log('Mute restored after HOME');
                    }

                    if (navigator.vibrate) {
                        navigator.vibrate(50);
                    }
                    return;
                } catch (error) {
                    console.error('Error sending key:', error);
                    showError('Failed to send key');
                    return;
                }
            }

            console.log('Sending key:', keyCode);
            try {
                const response = await fetch('api/send_key', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key: keyCode, tv_id: selectedTvId.value })
                });

                if (!response.ok) {
                    const data = await response.json();
                    showError(data.error || 'Failed to send key');
                }

                // Haptic feedback (if supported)
                if (navigator.vibrate) {
                    navigator.vibrate(50);
                }
            } catch (error) {
                console.error('Error sending key:', error);
                showError('Failed to send key');
            }
        };

        /**
         * Launch an app on Android TV
         */
        const launchApp = async (appId) => {
            if (!connectionStatus.value) {
                showError('Not connected to TV');
                return;
            }

            console.log('Launching app:', appId);
            try {
                const response = await fetch('api/launch_app', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ launcher_id: appId, tv_id: selectedTvId.value })
                });

                if (!response.ok) {
                    const data = await response.json();
                    showError(data.error || 'Failed to launch app');
                }

                // Haptic feedback
                if (navigator.vibrate) {
                    navigator.vibrate([50, 100, 50]);
                }
            } catch (error) {
                console.error('Error launching app:', error);
                showError('Failed to launch app');
            }
        };

        /**
         * Submit pairing code to server
         */
        const submitPairingCode = async () => {
            if (!pairingCode.value || pairingCode.value.length < 4) {
                showError('Please enter a valid pairing code');
                return;
            }

            console.log('Submitting pairing code:', pairingCode.value);
            pairingInProgress.value = true;

            try {
                const response = await fetch('api/pairing_code', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: pairingCode.value, tv_id: selectedTvId.value })
                });

                const data = await response.json();
                console.log('Pairing code response:', data);

                if (!response.ok) {
                    showError(data.error || 'Failed to submit pairing code');
                    pairingInProgress.value = false;
                } else {
                    // Keep checking status to see when pairing completes
                    setStatusPolling(500);
                }
            } catch (error) {
                console.error('Error submitting pairing code:', error);
                showError('Failed to submit pairing code');
                pairingInProgress.value = false;
            }
        };

        /**
         * Close pairing modal
         */
        const closePairingModal = () => {
            showPairingModal.value = false;
            pairingCode.value = '';
            pairingInProgress.value = false;
        };

        /**
         * Show error message
         */
        const showError = (message) => {
            errorMessage.value = message;

            // Auto-hide after 5 seconds
            setTimeout(() => {
                errorMessage.value = '';
            }, 5000);
        };



        /**
         * Robust keyboard input handling
         */
        const handleKeyboardInput = (event) => {
            const current = keyboardText.value;
            const previous = lastSentText.value;

            // Update lastSentText IMMEDIATELY to prevent double-processing if events fire fast
            lastSentText.value = current;

            if (current === previous) return;

            // Common case: typing characters at the end
            if (current.startsWith(previous)) {
                const added = current.slice(previous.length);
                if (added.length > 0) {
                    sendText(added);
                }
            }
            // Common case: backspacing at the end
            else if (previous.startsWith(current)) {
                const diff = previous.length - current.length;
                for (let i = 0; i < diff; i++) {
                    sendKey('KEYCODE_DEL');
                }
            }
            // Edge case: replacement, middle-typing, or pasting
            else {
                // Find shared prefix
                let i = 0;
                while (i < current.length && i < previous.length && current[i] === previous[i]) {
                    i++;
                }

                // Delete diverging part of previous
                const toDelete = previous.length - i;
                for (let d = 0; d < toDelete; d++) {
                    sendKey('KEYCODE_DEL');
                }

                // Add diverging part of current
                const toAdd = current.slice(i);
                if (toAdd.length > 0) {
                    sendText(toAdd);
                }
            }
        };

        /**
         * Global keyboard listener for D-pad and navigation
         */
        const handleGlobalKeyDown = (event) => {
            // Only forward volume events actually delivered by the foreground browser.
            const volumeKeys = {
                AudioVolumeUp: 'KEYCODE_VOLUME_UP', VolumeUp: 'KEYCODE_VOLUME_UP',
                AudioVolumeDown: 'KEYCODE_VOLUME_DOWN', VolumeDown: 'KEYCODE_VOLUME_DOWN',
                AudioVolumeMute: 'KEYCODE_VOLUME_MUTE', VolumeMute: 'KEYCODE_VOLUME_MUTE'
            };
            const volumeKey = volumeKeys[event.key] || volumeKeys[event.code];
            if (volumeKey) {
                if (!document.hidden && connectionStatus.value && !event.defaultPrevented) {
                    event.preventDefault();
                    if (!event.repeat || volumeKey !== 'KEYCODE_VOLUME_MUTE') sendKey(volumeKey);
                }
                return;
            }
            // If the user is typing in an input field, don't trigger global hotkeys
            const isInputFocus = event.target.tagName === 'INPUT' ||
                event.target.tagName === 'TEXTAREA' ||
                event.target.isContentEditable;

            if (isInputFocus) {
                return;
            }

            const keyMap = {
                'ArrowUp': 'KEYCODE_DPAD_UP',
                'ArrowDown': 'KEYCODE_DPAD_DOWN',
                'ArrowLeft': 'KEYCODE_DPAD_LEFT',
                'ArrowRight': 'KEYCODE_DPAD_RIGHT',
                'Enter': 'KEYCODE_DPAD_CENTER',
                'Backspace': 'KEYCODE_BACK',
                'Escape': 'KEYCODE_BACK',
                'h': 'KEYCODE_HOME',
                'Home': 'KEYCODE_HOME',
                ' ': 'KEYCODE_MEDIA_PLAY_PAUSE',
            };

            const keyCode = keyMap[event.key];
            if (keyCode) {
                event.preventDefault();
                sendKey(keyCode);
            }
        };

        /**
         * Send text to Android TV
         */
        const sendText = (text) => {
            if (!connectionStatus.value || !text) return;

            try {
                fetch('api/send_text', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: text, tv_id: selectedTvId.value })
                });

                if (navigator.vibrate) {
                    navigator.vibrate(10);
                }
            } catch (error) {
                console.error('Error sending text:', error);
            }
        };

        /**
         * Send the entire text block at once (Better for Google TV Search)
         */
        const submitFullText = async () => {
            if (!keyboardText.value || !connectionStatus.value) return;

            try {
                await fetch('api/send_text', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        text: keyboardText.value,
                        enter: autoEnter.value,
                        tv_id: selectedTvId.value
                    })
                });

                // Set lastSentText so characters aren't re-sent if typing continues
                lastSentText.value = keyboardText.value;

                if (navigator.vibrate) {
                    navigator.vibrate([50, 30, 50]);
                }
            } catch (error) {
                console.error('Error submitting full text:', error);
                showError('Failed to send text');
            }
        };

        /**
         * Handle keydown for special keys like Enter
         */
        const handleKeyDown = (event) => {
            if (event.key === 'Enter') {
                sendKey('KEYCODE_ENTER');
            } else if (event.key === 'Backspace' && keyboardText.value === '') {
                // If input is empty, still send backspace to TV
                sendKey('KEYCODE_DEL');
            }
        };

        /**
         * Send special key (backspace, enter, space)
         */
        const sendSpecialKey = (keyCode) => {
            sendKey(keyCode);
            // Refocus input after clicking a button
            if (keyboardInput.value) {
                keyboardInput.value.focus();
            }
        };

        /**
         * Clear keyboard text
         */
        const clearKeyboardText = () => {
            keyboardText.value = '';
            lastSentText.value = '';
            setTimeout(() => {
                if (keyboardInput.value) {
                    keyboardInput.value.focus();
                }
            }, 50);
        };

        /**
         * Install the app
         */
        const installApp = async () => {
            if (!deferredPrompt.value) return;

            // Show the install prompt
            deferredPrompt.value.prompt();

            // Wait for the user to respond to the prompt
            const { outcome } = await deferredPrompt.value.userChoice;
            console.log(`User response to the install prompt: ${outcome}`);

            // We've used the prompt, and can't use it again, throw it away
            deferredPrompt.value = null;
            showInstallButton.value = false;
        };

        /**
         * Refresh the page to apply updates
         */
        const refreshApp = () => {
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistration().then((registration) => {
                    if (registration && registration.waiting) {
                        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                    }
                    window.location.reload();
                });
            } else {
                window.location.reload();
            }
        };

        /**
         * Listen for server events (Long Polling)
         */
        const listenForEvents = async () => {
            if (!connectionStatus.value) {
                // effective waiting if not connected
                setTimeout(listenForEvents, 3000);
                return;
            }

            try {
                const eventTvId = selectedTvId.value;
                const response = await fetch(`api/events?tv_id=${encodeURIComponent(eventTvId)}`);
                if (response.ok) {
                    const event = await response.json();
                    if (eventTvId !== selectedTvId.value) return listenForEvents();

                    if (event.type === 'ime_show' || event.type === 'ime_focus') {
                        console.log('IME event received:', event.data);

                        // Update current text if provided
                        if (event.data && event.data.value !== undefined) {
                            keyboardText.value = event.data.value;
                            lastSentText.value = event.data.value; // Sync to avoid re-sending
                        }

                        // Focus the keyboard input and scroll it into view
                        await nextTick();
                        if (keyboardInput.value) {
                            keyboardInput.value.focus();
                            keyboardInput.value.scrollIntoView({ behavior: 'smooth', block: 'center' });

                            if (event.data) {
                                const textLength = keyboardText.value.length;
                                const eventStart = event.data.start == null ? textLength : event.data.start;
                                const start = Math.max(0, Math.min(eventStart, textLength));
                                const eventEnd = event.data.end == null ? start : event.data.end;
                                const end = Math.max(start, Math.min(eventEnd, textLength));
                                keyboardInput.value.setSelectionRange(start, end);
                            }

                            // Visual feedback
                            console.log("Keyboard auto-focused!");
                        }
                    }
                }
            } catch (e) {
                console.error("Error listening for events:", e);
                // Wait a bit before retrying on error
                await new Promise(r => setTimeout(r, 2000));
            }

            // Loop
            if (!document.hidden) {
                listenForEvents();
            } else {
                // precise backoff if tab hidden
                setTimeout(listenForEvents, 1000);
            }
        };

        /**
         * Lifecycle: Component mounted
         */
        onMounted(() => {
            console.log('Vue app mounted');

            // Add global keyboard listener
            window.addEventListener('keydown', handleGlobalKeyDown);

            // Detect standalone mode (already installed and running)
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
            if (isStandalone) {
                console.log('App is already running in standalone mode');
                showInstallButton.value = false;
            }


            // Restore this client's last TV and connect without an extra tap.
            refreshTvs().then(async () => {
                await checkStatus();
                if (selectedTvId.value) {
                    await connectToTV();
                }
            }).catch((error) => {
                console.error('Failed to initialize TVs:', error);
                showError('Failed to load configured TVs');
            });

            // Keep status icons current after the initial connection attempt.
            setStatusPolling(2000);

            // Start listening for server events (long polling)
            listenForEvents();

            // Check for secure context
            if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
                console.warn('PWA installation requires HTTPS or localhost. Current context is not secure.');
            }

            // Detect iOS
            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
            if (isIOS && !isStandalone) {
                console.log('iOS detected: To install, tap Share and "Add to Home Screen"');
                pwaHelpMessage.value = 'On iOS: Tap Share icon then "Add to Home Screen"';
                showPwaHelp.value = true;
            }

            // Diagnostic timer to show why install button might be missing
            setTimeout(async () => {
                const currentIsStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

                if (!showInstallButton.value && !currentIsStandalone && !isIOS) {
                    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
                        pwaHelpMessage.value = 'PWA requires HTTPS (currently using insecure HTTP)';
                        showPwaHelp.value = true;
                    } else {
                        // Check if service worker is registered. If it is, and we're here,
                        // it's likely already installed or requirements are met but browser is waiting.
                        try {
                            const registrations = await navigator.serviceWorker.getRegistrations();
                            if (registrations.length === 0) {
                                pwaHelpMessage.value = 'PWA requirements not met';
                                showPwaHelp.value = true;
                            } else {
                                // Likely already installed, hide the help message
                                showPwaHelp.value = false;
                            }
                        } catch (e) {
                            pwaHelpMessage.value = 'PWA requirements not met';
                            showPwaHelp.value = true;
                        }
                    }
                }
            }, 5000);

            // Listen for beforeinstallprompt event
            window.addEventListener('beforeinstallprompt', (e) => {
                console.log('beforeinstallprompt event fired');
                // Prevent Chrome 67 and earlier from automatically showing the prompt
                e.preventDefault();
                // Stash the event so it can be triggered later.
                deferredPrompt.value = e;
                // Update UI notify the user they can install the PWA
                showInstallButton.value = true;
            });

            // Listen for appinstalled event
            window.addEventListener('appinstalled', (evt) => {
                console.log('App was installed');
                showInstallButton.value = false;
                deferredPrompt.value = null;
            });

            // Register service worker for PWA
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.register('sw.js?v=__VERSION__').then((registration) => {
                    console.log('Service worker registered successfully with scope:', registration.scope);

                    // Check for updates
                    registration.onupdatefound = () => {
                        console.log('New update found, installing...');
                        const installingWorker = registration.installing;
                        installingWorker.onstatechange = () => {
                            console.log('Service worker state changed to:', installingWorker.state);
                            if (installingWorker.state === 'installed') {
                                if (navigator.serviceWorker.controller) {
                                    // New content is available; please refresh.
                                    console.log('New content is available; please refresh.');
                                    updateAvailable.value = true;
                                } else {
                                    // Content is cached for offline use.
                                    console.log('Content is cached for offline use.');
                                }
                            }
                        };
                    };
                }).catch((error) => {
                    console.error('Service worker registration failed:', error);
                });
            } else {
                console.warn('Service workers are not supported in this browser.');
            }
        });

        /**
         * Lifecycle: Component unmounted
         */
        onUnmounted(() => {
            console.log('Vue app unmounted');

            // Remove global keyboard listener
            window.removeEventListener('keydown', handleGlobalKeyDown);

            // Clean up interval
            if (statusCheckInterval) {
                clearInterval(statusCheckInterval);
            }
        });

        // Return reactive state and methods to template
        return {
            // State
            connectionStatus,
            connecting,
            tvs,
            selectedTv,
            selectedTvId,
            showTvMenu,
            showAddTvModal,
            newTvName,
            newTvHost,
            addingTv,
            connectionIcon,
            connectionIconClass,
            connectionLabel,
            showPairingModal,
            pairingCode,
            pairingInProgress,
            apps,
            tvName,
            version,
            errorMessage,
            keyboardText,
            keyboardInput,
            lastSentText,
            showInstallButton,
            updateAvailable,
            showPwaHelp,
            pwaHelpMessage,
            currentView,
            allApps,
            adminURL,
            adminStatus,
            savingAdmin,
            companionBusy,
            saveAdmin,
            downloadDiagnostics,
            launchCompanionAction,
            configuredTvId,
            configuredAppIds,
            orderedTvApps,
            tvAppsDirty,
            pendingTvCount,
            toggleTvApp,
            savingTvApps,
            showAppModal,
            editingAppId,
            appFormName,
            appFormPackageId,
            appFormCompanion,
            appFormInstallURL,
            appFormIconClass,
            appFormIconURL,
            appPreset,
            availablePresets,
            chooseAppPreset,
            iconImage,
            iconFailed,
            materialIcon,
            appIconFile,
            editingAppHasUploadedIcon,
            removeAppIcon,
            savingApp,

            // Methods
            sendKey,
            launchApp,
            submitPairingCode,
            closePairingModal,
            connectToTV,
            selectTv,
            toggleTvMenu,
            openAddTv,
            addTv,
            forgetTv,
            openLauncherView,
            openRemoteView,
            selectConfiguredTv,
            saveTvAppConfiguration,
            openAddApp,
            openEditApp,
            handleAppIconChange,
            saveApp,
            deleteEditingApp,
            moveTvAppUp,
            moveTvAppDown,
            handleKeyboardInput,
            handleKeyDown,
            sendSpecialKey,
            clearKeyboardText,
            submitFullText,
            autoEnter,
            installApp,
            refreshApp
        };
    }
}).mount('#app');
