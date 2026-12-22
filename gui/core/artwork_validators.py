import os
import re

def _with_webp_variants(names: list[str]) -> list[str]:
    out = list(names)
    seen = {n.lower() for n in out}
    for n in names:
        stem, ext = os.path.splitext(n)
        if ext.lower() in (".jpg", ".jpeg", ".png"):
            webp = f"{stem}.webp"
            if webp.lower() not in seen:
                seen.add(webp.lower())
                out.append(webp)
    return out


class ArtworkValidator:
    """Base class defining artwork naming conventions for media servers."""

    def __init_subclass__(cls, **kwargs):
        super().__init_subclass__(**kwargs)
        for attr_name in (
            "get_movie_poster_names", "get_movie_backdrop_names", "get_movie_logo_names",
            "get_movie_banner_names", "get_movie_thumb_names", "get_series_poster_names",
            "get_series_backdrop_names", "get_series_logo_names", "get_series_banner_names",
            "get_season_poster_names",
        ):
            orig = cls.__dict__.get(attr_name)
            if callable(orig):
                def _wrap(fn):
                    return lambda self, *a, **kw: _with_webp_variants(fn(self, *a, **kw))
                setattr(cls, attr_name, _wrap(orig))
    
    @property
    def server_name(self) -> str:
        raise NotImplementedError
        
    def matches_artwork_name(self, filename: str, expected_name: str) -> bool:
        """Checks if a filename matches an expected artwork name, including allowed numbered suffixes."""
        filename_lower = filename.lower()
        expected_lower = expected_name.lower()
        if filename_lower == expected_lower:
            return True
            
        stem, ext = os.path.splitext(expected_lower)
        exts = {'.jpg', '.jpeg', '.png', '.webp'}
        if ext not in exts:
            return False
            
        # Select suffix conventions based on media server
        server = self.server_name.lower()
        if server == "plex":
            # Plex only allows hyphenated numbers (e.g., fanart-1.jpg, but not fanart1.jpg)
            pattern = rf"^{re.escape(stem)}(?:-\d+)?\.(?:jpg|jpeg|png|webp)$"
        else:
            # Emby and Jellyfin allow both (e.g., fanart1.jpg, fanart-1.jpg)
            pattern = rf"^{re.escape(stem)}(?:[-_]\d+|\d+)?\.(?:jpg|jpeg|png|webp)$"
            
        return bool(re.match(pattern, filename_lower))

    def has_artwork_file(self, directory: str, expected_names: list[str]) -> bool:
        """Checks if a directory contains any file matching the expected artwork names."""
        if not os.path.isdir(directory):
            return False
        try:
            entries = os.listdir(directory)
        except OSError:
            return False
            
        for name in expected_names:
            if "/" in name:
                # Handle subdirectory paths (e.g., "Staffel 01/folder.jpg")
                sub_dir, sub_name = name.split("/", 1)
                if self.has_artwork_file(os.path.join(directory, sub_dir), [sub_name]):
                    return True
                continue
                
            for entry in entries:
                if self.matches_artwork_name(entry, name):
                    return True
        return False

    def find_existing_artwork_relpath(self, directory: str, expected_names: list[str]) -> str | None:
        """Returns the first existing non-symlink artwork relative path (using '/') under directory, or None."""
        if not directory or not os.path.isdir(directory) or os.path.islink(directory):
            return None
        try:
            entries = sorted(os.listdir(directory))
        except OSError:
            return None

        for name in expected_names:
            if "/" in name:
                sub_dir, sub_name = name.split("/", 1)
                sub_path = os.path.join(directory, sub_dir)
                if os.path.islink(sub_path):
                    continue
                found = self.find_existing_artwork_relpath(sub_path, [sub_name])
                if found:
                    return f"{sub_dir}/{found}"
                continue

            for entry in entries:
                entry_path = os.path.join(directory, entry)
                if os.path.islink(entry_path) or not os.path.isfile(entry_path):
                    continue
                if self.matches_artwork_name(entry, name):
                    return entry
        return None

    def resolve_season_poster_relpath(self, show_dir: str, season_num: int) -> str:
        """Resolves canonical relative path for writing a season poster (honoring existing Plex season folders)."""
        s_num = int(season_num)
        pref = self.get_preferred_season_poster_name(s_num)
        if "/" not in pref:
            return pref
        default_sub, filename = pref.split("/", 1)
        if show_dir and os.path.isdir(show_dir) and not os.path.islink(show_dir):
            s_str = str(s_num).zfill(2)
            if s_num == 0:
                candidates = ("Specials", "Staffel 0", "Staffel 00", "Season 00", "Season 0")
            else:
                candidates = (f"Staffel {s_num}", f"Staffel {s_str}", f"Season {s_str}", f"Season {s_num}")
            try:
                dir_entries = [
                    e for e in sorted(os.listdir(show_dir))
                    if not os.path.islink(os.path.join(show_dir, e)) and os.path.isdir(os.path.join(show_dir, e))
                ]
            except OSError:
                dir_entries = []
            by_lower = {e.lower(): e for e in dir_entries}
            for cand in candidates:
                matched = by_lower.get(cand.lower())
                if matched:
                    return f"{matched}/{filename}"
        return f"{default_sub}/{filename}"

    @property
    def supports_banners(self) -> bool:
        return True
        
    @property
    def supports_logos(self) -> bool:
        return True
        
    @property
    def supports_thumbs(self) -> bool:
        return True

    @property
    def supports_season_posters(self) -> bool:
        return True

    # --- Movie Artwork Conventions ---
    
    def get_movie_poster_names(self, video_filename: str) -> list[str]:
        """Returns valid filenames for a movie's poster."""
        raise NotImplementedError
        
    def get_movie_backdrop_names(self, video_filename: str) -> list[str]:
        """Returns valid filenames for a movie's fanart/backdrop."""
        raise NotImplementedError
        
    def get_movie_logo_names(self, video_filename: str) -> list[str]:
        """Returns valid filenames for a movie's logo."""
        raise NotImplementedError
        
    def get_movie_banner_names(self, video_filename: str) -> list[str]:
        """Returns valid filenames for a movie's banner."""
        raise NotImplementedError
        
    def get_movie_thumb_names(self, video_filename: str) -> list[str]:
        """Returns valid filenames for a movie's landscape thumbnail."""
        raise NotImplementedError

    # --- TV Show Artwork Conventions ---
    
    def get_series_poster_names(self) -> list[str]:
        """Returns valid filenames for a TV show's poster (placed in show root)."""
        raise NotImplementedError
        
    def get_series_backdrop_names(self) -> list[str]:
        """Returns valid filenames for a TV show's fanart/backdrop (placed in show root)."""
        raise NotImplementedError
        
    def get_series_logo_names(self) -> list[str]:
        """Returns valid filenames for a TV show's logo (placed in show root)."""
        raise NotImplementedError
        
    def get_series_banner_names(self) -> list[str]:
        """Returns valid filenames for a TV show's banner (placed in show root)."""
        raise NotImplementedError
        
    def get_season_poster_names(self, season_num: int) -> list[str]:
        """Returns valid filenames for a TV show's season poster (absolute path/relative to show root)."""
        raise NotImplementedError

    # --- Preferred Download Names ---
    
    def get_preferred_movie_poster_name(self, video_filename: str) -> str:
        return self.get_movie_poster_names(video_filename)[0]
        
    def get_preferred_movie_backdrop_name(self, video_filename: str) -> str:
        return self.get_movie_backdrop_names(video_filename)[0]
        
    def get_preferred_movie_logo_name(self, video_filename: str) -> str:
        return self.get_movie_logo_names(video_filename)[0]
        
    def get_preferred_movie_banner_name(self, video_filename: str) -> str:
        return self.get_movie_banner_names(video_filename)[0]
        
    def get_preferred_movie_thumb_name(self, video_filename: str) -> str:
        return self.get_movie_thumb_names(video_filename)[0]

    def get_preferred_series_poster_name(self) -> str:
        return self.get_series_poster_names()[0]
        
    def get_preferred_series_backdrop_name(self) -> str:
        return self.get_series_backdrop_names()[0]
        
    def get_preferred_series_logo_name(self) -> str:
        return self.get_series_logo_names()[0]
        
    def get_preferred_series_banner_name(self) -> str:
        return self.get_series_banner_names()[0]
        
    def get_preferred_season_poster_name(self, season_num: int) -> str:
        """Returns the preferred file path (relative to show root) for a season poster."""
        s_num = int(season_num)
        if s_num == 0:
            return "season-specials.jpg"
        return f"season{s_num:02d}.jpg"


class EmbyArtworkValidator(ArtworkValidator):
    """Emby specific artwork naming conventions."""
    
    @property
    def server_name(self) -> str:
        return "emby"

    def get_movie_poster_names(self, video_filename: str) -> list[str]:
        # Emby prefers poster.jpg/png inside folder, but allows file-specific naming
        base, _ = os.path.splitext(video_filename)
        return [
            "poster.jpg", "poster.png", "folder.jpg", "folder.png",
            f"{base}-poster.jpg", f"{base}-poster.png"
        ]
        
    def get_movie_backdrop_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "fanart.jpg", "fanart.png", "backdrop.jpg", "backdrop.png",
            f"{base}-fanart.jpg", f"{base}-fanart.png",
            f"{base}-backdrop.jpg", f"{base}-backdrop.png"
        ]
        
    def get_movie_logo_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "logo.png", "clearlogo.png",
            f"{base}-logo.png", f"{base}-clearlogo.png"
        ]
        
    def get_movie_banner_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "banner.jpg", "banner.png",
            f"{base}-banner.jpg", f"{base}-banner.png"
        ]
        
    def get_movie_thumb_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "thumb.jpg", "thumb.png", "landscape.jpg", "landscape.png",
            f"{base}-thumb.jpg", f"{base}-thumb.png"
        ]

    def get_series_poster_names(self) -> list[str]:
        return ["poster.jpg", "poster.png", "folder.jpg", "folder.png"]
        
    def get_series_backdrop_names(self) -> list[str]:
        return ["fanart.jpg", "fanart.png", "backdrop.jpg", "backdrop.png"]
        
    def get_series_logo_names(self) -> list[str]:
        return ["logo.png", "clearlogo.png"]
        
    def get_series_banner_names(self) -> list[str]:
        return ["banner.jpg", "banner.png"]
        
    def get_season_poster_names(self, season_num: int) -> list[str]:
        s_num = int(season_num)
        s_str = str(s_num).zfill(2)
        # Emby supports 'season01.jpg' in show root, or 'folder.jpg'/'poster.jpg' inside season folder
        if s_num == 0:
            return [
                "season-specials.jpg", "season-specials.png",
                "season-specials-poster.jpg", "season-specials-poster.png",
                "season00.jpg", "season00.png",
                "Specials/folder.jpg", "Specials/folder.png",
                "Specials/poster.jpg", "Specials/poster.png",
                "Staffel 0/folder.jpg", "Staffel 0/folder.png",
                "Staffel 0/poster.jpg", "Staffel 0/poster.png",
                "Staffel 00/folder.jpg", "Staffel 00/folder.png",
                "Season 00/folder.jpg", "Season 00/folder.png",
            ]
        raw = [
            f"season{s_str}.jpg", f"season{s_str}.png",
            f"season{s_str}-poster.jpg", f"season{s_str}-poster.png",
            f"Staffel {s_num}/folder.jpg", f"Staffel {s_num}/folder.png",
            f"Staffel {s_num}/poster.jpg", f"Staffel {s_num}/poster.png",
            f"Staffel {s_str}/folder.jpg", f"Staffel {s_str}/folder.png",
            f"Staffel {s_str}/poster.jpg", f"Staffel {s_str}/poster.png",
            f"Season {s_str}/folder.jpg", f"Season {s_str}/folder.png",
            f"Season {s_str}/poster.jpg", f"Season {s_str}/poster.png",
        ]
        return list(dict.fromkeys(raw))


class JellyfinArtworkValidator(ArtworkValidator):
    """Jellyfin specific artwork naming conventions (very similar to Emby but prefers backdrop over fanart)."""
    
    @property
    def server_name(self) -> str:
        return "jellyfin"

    def get_movie_poster_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "poster.jpg", "poster.png", "folder.jpg", "folder.png",
            f"{base}-poster.jpg", f"{base}-poster.png"
        ]
        
    def get_movie_backdrop_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        # Jellyfin prefers 'backdrop.jpg' over 'fanart.jpg'
        return [
            "backdrop.jpg", "backdrop.png", "fanart.jpg", "fanart.png",
            f"{base}-backdrop.jpg", f"{base}-backdrop.png",
            f"{base}-fanart.jpg", f"{base}-fanart.png"
        ]
        
    def get_movie_logo_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "logo.png", "clearlogo.png",
            f"{base}-logo.png", f"{base}-clearlogo.png"
        ]
        
    def get_movie_banner_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "banner.jpg", "banner.png",
            f"{base}-banner.jpg", f"{base}-banner.png"
        ]
        
    def get_movie_thumb_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "thumb.jpg", "thumb.png",
            f"{base}-thumb.jpg", f"{base}-thumb.png"
        ]

    def get_series_poster_names(self) -> list[str]:
        return ["poster.jpg", "poster.png", "folder.jpg", "folder.png"]
        
    def get_series_backdrop_names(self) -> list[str]:
        return ["backdrop.jpg", "backdrop.png", "fanart.jpg", "fanart.png"]
        
    def get_series_logo_names(self) -> list[str]:
        return ["logo.png", "clearlogo.png"]
        
    def get_series_banner_names(self) -> list[str]:
        return ["banner.jpg", "banner.png"]
        
    def get_preferred_season_poster_name(self, season_num: int) -> str:
        s_num = int(season_num)
        if s_num == 0:
            return "season-specials-poster.jpg"
        return f"season{s_num:02d}-poster.jpg"

    def get_season_poster_names(self, season_num: int) -> list[str]:
        s_num = int(season_num)
        s_str = str(s_num).zfill(2)
        if s_num == 0:
            raw = [
                "season-specials-poster.jpg", "season-specials-poster.png",
                "season-specials.jpg", "season-specials.png",
                "season00-poster.jpg", "season00-poster.png",
                "season00.jpg", "season00.png",
            ]
            for folder in ("Specials", "Staffel 0", "Staffel 00", "Season 00"):
                for base in ("poster", "folder", "cover"):
                    raw.extend((f"{folder}/{base}.jpg", f"{folder}/{base}.png"))
            return list(dict.fromkeys(raw))
        raw = [
            f"season{s_str}-poster.jpg", f"season{s_str}-poster.png",
            f"season{s_str}.jpg", f"season{s_str}.png",
        ]
        for folder in (f"Staffel {s_num}", f"Staffel {s_str}", f"Season {s_str}", f"Season {s_num}"):
            for base in ("poster", "folder", "cover"):
                raw.extend((f"{folder}/{base}.jpg", f"{folder}/{base}.png"))
        return list(dict.fromkeys(raw))


class PlexArtworkValidator(ArtworkValidator):
    """Plex specific artwork naming conventions."""
    
    @property
    def server_name(self) -> str:
        return "plex"
        
    @property
    def supports_banners(self) -> bool:
        # Plex supports banners for shows but less common for movies
        return True
        
    @property
    def supports_logos(self) -> bool:
        # Plex supports logos natively with new agents
        return True

    def get_movie_poster_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        # Plex supports poster, cover, default, folder, or file-specific
        return [
            "poster.jpg", "poster.png", "folder.jpg", "folder.png",
            "cover.jpg", "cover.png", "default.jpg", "default.png",
            f"{base}-poster.jpg", f"{base}-poster.png",
            f"{base}.jpg", f"{base}.png"
        ]
        
    def get_movie_backdrop_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "fanart.jpg", "fanart.png", "background.jpg", "background.png",
            "art.jpg", "art.png", "backdrop.jpg", "backdrop.png",
            f"{base}-fanart.jpg", f"{base}-fanart.png"
        ]
        
    def get_movie_logo_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "logo.png", "clearlogo.png",
            f"{base}-logo.png", f"{base}-clearlogo.png"
        ]
        
    def get_movie_banner_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "banner.jpg", "banner.png",
            f"{base}-banner.jpg", f"{base}-banner.png"
        ]
        
    def get_movie_thumb_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return [
            "thumb.jpg", "thumb.png",
            f"{base}-thumb.jpg", f"{base}-thumb.png"
        ]

    def get_series_poster_names(self) -> list[str]:
        return ["poster.jpg", "poster.png", "folder.jpg", "folder.png", "show.jpg", "show.png"]
        
    def get_series_backdrop_names(self) -> list[str]:
        return ["fanart.jpg", "fanart.png", "background.jpg", "background.png", "art.jpg", "art.png", "backdrop.jpg", "backdrop.png"]
        
    def get_series_logo_names(self) -> list[str]:
        return ["logo.png", "clearlogo.png"]
        
    def get_series_banner_names(self) -> list[str]:
        return ["banner.jpg", "banner.png"]
        
    def get_preferred_season_poster_name(self, season_num: int) -> str:
        s_num = int(season_num)
        if s_num == 0:
            return "Staffel 0/season-specials-poster.jpg"
        return f"Staffel {s_num}/season{s_num:02d}.jpg"

    def get_season_poster_names(self, season_num: int) -> list[str]:
        s_num = int(season_num)
        s_str = str(s_num).zfill(2)
        if s_num == 0:
            folders = ("Staffel 0", "Specials", "Staffel 00", "Season 00")
            raw = []
            for folder in folders:
                raw.extend((
                    f"{folder}/season-specials-poster.jpg", f"{folder}/season-specials-poster.png",
                    f"{folder}/season00.jpg", f"{folder}/season00.png",
                    f"{folder}/poster.jpg", f"{folder}/poster.png",
                    f"{folder}/folder.jpg", f"{folder}/folder.png",
                ))
            raw.extend((
                "season-specials-poster.jpg", "season-specials-poster.png",
                "season-specials.jpg", "season-specials.png",
                "season00.jpg", "season00.png",
            ))
            return list(dict.fromkeys(raw))
        folders = (f"Staffel {s_num}", f"Staffel {s_str}", f"Season {s_str}", f"Season {s_num}")
        raw = []
        for folder in folders:
            raw.extend((
                f"{folder}/season{s_str}.jpg", f"{folder}/season{s_str}.png",
                f"{folder}/poster.jpg", f"{folder}/poster.png",
                f"{folder}/folder.jpg", f"{folder}/folder.png",
            ))
        raw.extend((
            f"season{s_str}.jpg", f"season{s_str}.png",
            f"season{s_str}-poster.jpg", f"season{s_str}-poster.png",
        ))
        return list(dict.fromkeys(raw))


class NoneArtworkValidator(ArtworkValidator):
    """Validator for disabled/unsupported media server configurations (no season poster support)."""

    @property
    def server_name(self) -> str:
        return "none"

    @property
    def supports_season_posters(self) -> bool:
        return False

    def get_movie_poster_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return ["poster.jpg", "poster.png", "folder.jpg", "folder.png", f"{base}-poster.jpg", f"{base}-poster.png"]

    def get_movie_backdrop_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return ["backdrop.jpg", "backdrop.png", "fanart.jpg", "fanart.png", f"{base}-fanart.jpg", f"{base}-fanart.png"]

    def get_movie_logo_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return ["logo.png", "clearlogo.png", f"{base}-logo.png", f"{base}-clearlogo.png"]

    def get_movie_banner_names(self, video_filename: str) -> list[str]:
        return ["banner.jpg", "banner.png"]

    def get_movie_thumb_names(self, video_filename: str) -> list[str]:
        base, _ = os.path.splitext(video_filename)
        return ["thumb.jpg", "thumb.png", f"{base}-thumb.jpg", f"{base}-thumb.png"]

    def get_series_poster_names(self) -> list[str]:
        return ["poster.jpg", "poster.png", "folder.jpg", "folder.png"]

    def get_series_backdrop_names(self) -> list[str]:
        return ["backdrop.jpg", "backdrop.png", "fanart.jpg", "fanart.png"]

    def get_series_logo_names(self) -> list[str]:
        return ["logo.png", "clearlogo.png"]

    def get_series_banner_names(self) -> list[str]:
        return ["banner.jpg", "banner.png"]

    def get_season_poster_names(self, season_num: int) -> list[str]:
        return []


def get_validator(server_name: str) -> ArtworkValidator:
    """Factory to get the correct validator strategy."""
    name = (server_name or "emby").strip().lower()
    if name == "plex":
        return PlexArtworkValidator()
    elif name == "jellyfin":
        return JellyfinArtworkValidator()
    elif name in ("none", "disabled", "unsupported"):
        return NoneArtworkValidator()
    else:
        return EmbyArtworkValidator()


def get_basename_sidecar_suffixes() -> list[str]:
    """
    Returns a unified list of all basename-bound sidecar and metadata suffixes 
    (e.g., '.nfo', subtitle extensions, and video-specific artwork suffixes like 
    '-poster.jpg', '-fanart.jpg', '-backdrop.jpg', etc.) that are appended directly 
    to a video file's base name (e.g. video_base + suffix).
    
    Excludes standalone/folder-level artworks like 'poster.jpg' or 'fanart.jpg'.
    """
    # 1. Base NFO
    suffixes = ['.nfo']
    
    # 2. Subtitles (with and without language codes)
    sub_formats = ['.srt', '.vtt', '.ass', '.ssa', '.sub', '.idx']
    for fmt in sub_formats:
        suffixes.append(fmt)
        for lang in ['de', 'en']:
            suffixes.append(f'.{lang}{fmt}')
            suffixes.append(f'.{lang}.forced{fmt}')
            
    # 3. Base-specific artwork suffixes across all servers
    for art in ['-poster', '-fanart', '-backdrop', '-logo', '-clearlogo', '-banner', '-thumb', '-landscape']:
        for ext in ['.jpg', '.jpeg', '.png', '.webp']:
            suffixes.append(f"{art}{ext}")
            
    # Remove duplicates but maintain order
    seen = set()
    return [x for x in suffixes if not (x in seen or seen.add(x))]


def get_all_allowed_metadata_names() -> list[str]:
    """
    Returns a list of all standalone/folder-level artwork and metadata names 
    supported by all configured media servers (Emby, Jellyfin, Plex).
    """
    validators = [EmbyArtworkValidator(), JellyfinArtworkValidator(), PlexArtworkValidator()]
    names = ['tvshow.nfo', 'season.nfo', 'movie.nfo']
    
    for val in validators:
        # Standard series-level artwork names
        names.extend(val.get_series_poster_names())
        names.extend(val.get_series_backdrop_names())
        names.extend(val.get_series_logo_names())
        names.extend(val.get_series_banner_names())
        
        # Standard movie-level artwork names (static ones that don't start with the dummy file name prefix)
        for name in val.get_movie_poster_names("dummy.mkv"):
            if not name.startswith("dummy"):
                names.append(name)
        for name in val.get_movie_backdrop_names("dummy.mkv"):
            if not name.startswith("dummy"):
                names.append(name)
        for name in val.get_movie_logo_names("dummy.mkv"):
            if not name.startswith("dummy"):
                names.append(name)
        for name in val.get_movie_banner_names("dummy.mkv"):
            if not name.startswith("dummy"):
                names.append(name)
        for name in val.get_movie_thumb_names("dummy.mkv"):
            if not name.startswith("dummy"):
                names.append(name)
                
    # Also add season poster formats for seasons 0 to 20
    for s in range(21):
        for val in validators:
            for name in val.get_season_poster_names(s):
                names.append(name)
                
    seen = set()
    return [x for x in names if not (x in seen or seen.add(x))]

