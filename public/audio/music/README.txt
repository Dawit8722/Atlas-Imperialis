RealmSmith Soundtrack Drop-In Folder
===================================

1. Copy your .mp3, .ogg, or .m4a soundtrack files into this directory:
   public/audio/music/

2. Register each file in:
   src/data/soundtrackManifest.ts

   Example entry:
   {
     id: 'peace_01',
     title: 'Highlands at Dawn',
     mood: 'peace', // 'title' | 'peace' | 'war' | 'crisis' | 'court'
     src: '/audio/music/highlands_at_dawn.mp3',
     composer: 'Optional',
     license: 'Optional',
     gain: 1.0,
   }

3. Enable Audio & Soundtrack Music inside Settings -> General -> Sound & Ambience.
   The player streams tracks lazily via dual decks with 3.5s crossfades,
   no-repeat shuffle, overlay muffling, and automatic ducking during event stings.
