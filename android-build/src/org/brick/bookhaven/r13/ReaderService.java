package org.brick.bookhaven.r13;

import android.app.*;
import android.content.Intent;
import android.graphics.Bitmap;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.media.MediaMetadata;
import android.os.IBinder;
import java.lang.ref.WeakReference;

public final class ReaderService extends Service {
    private static final String CHANNEL = "bookhaven.reader";
    private static final int ID = 42;
    static final String PLAY = "org.brick.bookhaven.r13.PLAY";
    static final String PAUSE = "org.brick.bookhaven.r13.PAUSE";
    static final String STOP = "org.brick.bookhaven.r13.STOP";
    static final String OPEN = "org.brick.bookhaven.r13.OPEN_READER";
    private static final String PREV = "org.brick.bookhaven.r13.PREV_PARAGRAPH";
    private static final String NEXT = "org.brick.bookhaven.r13.NEXT_PARAGRAPH";
    private static int total;
    private static String chapter = "";
    private static Bitmap cover;
    private static boolean previous, next;
    static boolean hasSession() { return active; }
    private static WeakReference<MainActivity> owner = new WeakReference<>(null);
    private static ReaderService current;
    private static String title = "";
    private static int page;
    private static boolean playing;
    private static boolean active;
    private MediaSession session;

    static void update(MainActivity activity, String book, int position, int amount, String section,
            Bitmap art, boolean reading, boolean canGoBack, boolean canGoNext) {
        if (!active && !reading) return; // Opening the app alone never creates a media session.
        owner = new WeakReference<>(activity);
        title = book;
        page = position;
        total = amount; chapter = section; cover = art;
        previous = canGoBack; next = canGoNext;
        playing = reading;
        if (active) {
            if (current != null) current.publish();
            return;
        }
        active = true;
        try {
            activity.startForegroundService(new Intent(activity, ReaderService.class));
        } catch (IllegalStateException | SecurityException e) {
            active = false; // Narration in the app remains usable if Android rejects background playback.
            android.util.Log.w("BookhavenReader", "Could not start media service", e);
        }
    }

    static void clear(MainActivity activity) {
        if (owner.get() != activity) return;
        active = false;
        playing = false;
        title = "";
        page = 0; total = 0; chapter = ""; cover = null; previous = false; next = false;
        owner.clear();
        if (current != null) current.finish();
    }

    @Override public void onCreate() {
        super.onCreate();
        current = this;
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL, "Audiolibros", NotificationManager.IMPORTANCE_LOW));
        session = new MediaSession(this, "Bookhaven Audiolibros");
        session.setSessionActivity(openBookhaven());
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { command(PLAY); }
            @Override public void onPause() { command(PAUSE); }
            @Override public void onStop() { command(STOP); }
            @Override public void onSkipToPrevious() { command(PREV); }
            @Override public void onSkipToNext() { command(NEXT); }
            @Override public void onCustomAction(String action, android.os.Bundle extras) {
                if (STOP.equals(action) || PREV.equals(action) || NEXT.equals(action)) command(action);
            }
        });
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        // A startForegroundService request must always be acknowledged, even if playback stopped meanwhile.
        publish();
        if (!active || owner.get() == null) finish();
        else if (intent != null) command(intent.getAction());
        return START_NOT_STICKY;
    }

    private void command(String action) {
        MainActivity activity = owner.get();
        if (activity == null) { finish(); return; }
        if (STOP.equals(action)) {
            activity.handleTransport("stop");
            clear(activity);
        } else if (PREV.equals(action) && previous) {
            activity.handleTransport("previous");
        } else if (NEXT.equals(action) && next) {
            activity.handleTransport("next");
        } else if (PAUSE.equals(action) && playing) {
            playing = false;
            activity.handleTransport("pause");
            publish();
        } else if (PLAY.equals(action) && !playing) {
            activity.handleTransport("play");
        }
    }

    private PendingIntent openBookhaven() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setAction(OPEN);
        intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent control(String action, int code) {
        return PendingIntent.getService(this, code, new Intent(this, ReaderService.class).setAction(action),
            PendingIntent.FLAG_IMMUTABLE);
    }

    private void publish() {
        if (session == null) return;
        String subtitle = "Página " + (page + 1) + (total > 0 ? " de " + total : "");
        if (!chapter.isEmpty()) subtitle += " · " + chapter;
        publishMetadata(subtitle);
        publishPlaybackState();
        Notification card = buildMediaNotification(subtitle);
        if (android.os.Build.VERSION.SDK_INT >= 29)
            startForeground(ID, card, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(ID, card);
    }

    private void publishMetadata(String subtitle) {
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, subtitle)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, subtitle);
        if (cover != null) {
            metadata.putBitmap(MediaMetadata.METADATA_KEY_ART,cover)
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,cover)
                .putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON,cover);
        }
        session.setMetadata(metadata.build());
    }

    private void publishPlaybackState() {
        PlaybackState.Builder state = new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                | (previous ? PlaybackState.ACTION_SKIP_TO_PREVIOUS : 0)
                | (next ? PlaybackState.ACTION_SKIP_TO_NEXT : 0))
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f);
        // Keep Stop in the expanded controls, even at the edges of the book.
        android.os.Bundle reserved = new android.os.Bundle();
        reserved.putBoolean("android.media.playback.ALWAYS_RESERVE_SPACE_FOR.ACTION_SKIP_TO_PREVIOUS", true);
        reserved.putBoolean("android.media.playback.ALWAYS_RESERVE_SPACE_FOR.ACTION_SKIP_TO_NEXT", true);
        state.setExtras(reserved).addCustomAction(STOP, "Detener y guardar", android.R.drawable.ic_menu_close_clear_cancel);
        session.setPlaybackState(state.build());
        session.setActive(active);
    }

    private Notification buildMediaNotification(String subtitle) {
        Notification.Builder builder = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title).setContentText(subtitle)
            .setContentIntent(openBookhaven())
            .setDeleteIntent(control(STOP, 3))
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setOnlyAlertOnce(true);
        if (cover != null) builder.setLargeIcon(cover);
        int compact = 0;
        if (previous) { builder.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous,
                "Párrafo anterior", control(PREV, 4)).build()); compact++; }
        builder.addAction(new Notification.Action.Builder(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                playing ? "Pausar" : "Reanudar", control(playing ? PAUSE : PLAY, playing ? 2 : 1)).build());
        compact++;
        if (next) { builder.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next,
                "Párrafo siguiente", control(NEXT, 5)).build()); compact++; }
        builder.addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,
                "Detener y guardar", control(STOP, 3)).build());
        int[] compactSlots = new int[compact];
        for (int i=0; i<compact; i++) compactSlots[i]=i;
        return builder.setStyle(new Notification.MediaStyle()
            .setMediaSession(session.getSessionToken()).setShowActionsInCompactView(compactSlots)).build();
    }

    private void finish() {
        if (session != null) session.setActive(false);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onTaskRemoved(Intent root) { command(STOP); }
    @Override public void onDestroy() {
        if (current == this) current = null;
        if (session != null) { session.release(); session = null; }
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
