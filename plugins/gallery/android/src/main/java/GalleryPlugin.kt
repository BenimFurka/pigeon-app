package com.furka.pigeon_app.gallery

import android.Manifest
import android.app.Activity
import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Size
import java.io.File
import androidx.core.content.ContextCompat
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.ByteArrayOutputStream

@InvokeArg
class ListMediaArgs {
    var kind: String? = null
    var offset: Int? = null
    var limit: Int? = null
}

@InvokeArg
class UriArgs {
    var uri: String? = null
}

@InvokeArg
class ThumbnailArgs {
    var uri: String? = null
    var size: Int? = null
}

@InvokeArg
class SaveToDownloadsArgs {
    var path: String? = null
    var fileName: String? = null
    var mimeType: String? = null
}

@TauriPlugin(
    permissions = [
        Permission(
            strings = [
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ],
            alias = "media"
        ),
        Permission(
            strings = [
                Manifest.permission.READ_MEDIA_AUDIO,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ],
            alias = "audio"
        ),
        Permission(
            strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE],
            alias = "downloads"
        )
    ]
)
class GalleryPlugin(private val activity: Activity) : Plugin(activity) {

    private val resolver get() = activity.contentResolver

    // region permissions

    private fun sdkInt() = Build.VERSION.SDK_INT

    private fun mediaPermissions(): Array<String> =
        if (sdkInt() >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO)
        } else {
            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }

    private fun audioPermissions(): Array<String> =
        if (sdkInt() >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf(Manifest.permission.READ_MEDIA_AUDIO)
        } else {
            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }

    private fun allGranted(perms: Array<String>): Boolean =
        perms.all {
            ContextCompat.checkSelfPermission(activity, it) == android.content.pm.PackageManager.PERMISSION_GRANTED
        }

    override fun getPermissionStates(): Map<String, PermissionState> {
        return mapOf(
            "media" to if (allGranted(mediaPermissions())) PermissionState.GRANTED else PermissionState.DENIED,
            "audio" to if (allGranted(audioPermissions())) PermissionState.GRANTED else PermissionState.DENIED,
            "downloads" to if (
                sdkInt() >= Build.VERSION_CODES.Q ||
                allGranted(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE))
            ) PermissionState.GRANTED else PermissionState.DENIED
        )
    }

    // endregion

    // region commands

    @Command
    fun listMedia(invoke: Invoke) {
        val args = invoke.parseArgs(ListMediaArgs::class.java)
        val kind = args.kind ?: "media"
        val offset = (args.offset ?: 0).coerceAtLeast(0)
        val limit = (args.limit ?: PAGE_SIZE).coerceIn(1, MAX_PAGE_SIZE)
        val granted = if (kind == "audio") {
            allGranted(audioPermissions())
        } else {
            allGranted(mediaPermissions())
        }
        if (!granted) {
            invoke.reject(if (kind == "audio") "Audio permission not granted" else "Media permission not granted")
            return
        }
        try {
            val items = if (kind == "audio") {
                queryAudio(offset, limit)
            } else {
                queryMediaFiles(offset, limit)
            }
            invoke.resolveObject(items)
        } catch (e: Exception) {
            invoke.reject("Failed to list media: ${e.javaClass.simpleName}: ${e.message}", e)
        }
    }

    @Command
    fun loadThumbnail(invoke: Invoke) {
        val args = invoke.parseArgs(ThumbnailArgs::class.java)
        val uriString = args.uri
        if (uriString.isNullOrEmpty()) {
            invoke.reject("Missing uri argument")
            return
        }
        val size = (args.size ?: THUMBNAIL_SIZE).coerceIn(MIN_THUMBNAIL_SIZE, MAX_THUMBNAIL_SIZE)
        try {
            val bitmap = loadBitmap(Uri.parse(uriString), size)
            if (bitmap == null) {
                invoke.reject("Failed to decode thumbnail")
                return
            }
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, THUMBNAIL_QUALITY, out)
            bitmap.recycle()
            val result = JSObject()
            result.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
            invoke.resolve(result)
        } catch (e: Exception) {
            invoke.reject("Failed to load thumbnail", e)
        }
    }

    @Command
    fun saveToDownloads(invoke: Invoke) {
        val args = invoke.parseArgs(SaveToDownloadsArgs::class.java)
        val path = args.path
        if (path.isNullOrEmpty()) {
            invoke.reject("Missing path argument")
            return
        }
        val source = File(path)
        if (!source.exists()) {
            invoke.reject("Source file not found")
            return
        }
        val fileName = sanitizeFileName(args.fileName ?: source.name)
        val mimeType = args.mimeType?.takeIf { it.isNotEmpty() } ?: "application/octet-stream"
        try {
            val uri = if (sdkInt() >= Build.VERSION_CODES.Q) {
                saveToMediaStore(source, fileName, mimeType)
            } else {
                if (!allGranted(arrayOf(Manifest.permission.WRITE_EXTERNAL_STORAGE))) {
                    invoke.reject("Storage permission not granted")
                    return
                }
                saveToLegacyDownloads(source, fileName)
            }
            val result = JSObject()
            result.put("uri", uri.toString())
            invoke.resolve(result)
        } catch (e: Exception) {
            invoke.reject("Failed to save media: ${e.message}", e)
        }
    }

    @Command
    fun readFile(invoke: Invoke) {
        val args = invoke.parseArgs(UriArgs::class.java)
        val uriString = args.uri
        if (uriString.isNullOrEmpty()) {
            invoke.reject("Missing uri argument")
            return
        }
        try {
            val input = resolver.openInputStream(Uri.parse(uriString))
                ?: throw IllegalStateException("Cannot open content uri")
            input.use { stream ->
                val out = ByteArrayOutputStream()
                val chunk = ByteArray(READ_CHUNK_SIZE)
                var total = 0L
                while (true) {
                    val read = stream.read(chunk)
                    if (read < 0) break
                    total += read
                    if (total > MAX_FILE_BYTES) {
                        invoke.reject("File is too large")
                        return
                    }
                    out.write(chunk, 0, read)
                }
                val bytes = out.toByteArray()
                val result = JSObject()
                result.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
                result.put("size", bytes.size)
                invoke.resolve(result)
            }
        } catch (e: Exception) {
            invoke.reject("Failed to read file", e)
        }
    }

    // endregion

    // region mediastore queries

    private fun queryCursor(
        collection: Uri,
        projection: Array<String>,
        selection: String?,
        offset: Int,
        limit: Int
    ): Cursor? {
        return if (sdkInt() >= Build.VERSION_CODES.Q) {
            val queryArgs = Bundle().apply {
                putInt(ContentResolver.QUERY_ARG_LIMIT, limit)
                putInt(ContentResolver.QUERY_ARG_OFFSET, offset)
                putStringArray(
                    ContentResolver.QUERY_ARG_SORT_COLUMNS,
                    arrayOf(MediaStore.MediaColumns.DATE_ADDED)
                )
                putInt(
                    ContentResolver.QUERY_ARG_SORT_DIRECTION,
                    ContentResolver.QUERY_SORT_DIRECTION_DESCENDING
                )
                if (selection != null) {
                    putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection)
                }
            }
            resolver.query(collection, projection, queryArgs, null)
        } else {
            val sortOrder = "${MediaStore.MediaColumns.DATE_ADDED} DESC LIMIT $limit OFFSET $offset"
            resolver.query(collection, projection, selection, null, sortOrder)
        }
    }

    private fun queryMediaFiles(offset: Int, limit: Int): List<Map<String, Any>> {
        val collection = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL)
        val projection = arrayOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.DATE_ADDED,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DURATION
        )
        var selection = "(${MediaStore.MediaColumns.MIME_TYPE} LIKE 'image/%'" +
            " OR ${MediaStore.MediaColumns.MIME_TYPE} LIKE 'video/%')"
        if (sdkInt() >= Build.VERSION_CODES.Q) {
            selection += " AND ${MediaStore.MediaColumns.IS_PENDING} = 0"
        }
        val items = mutableListOf<Map<String, Any>>()
        queryCursor(collection, projection, selection, offset, limit)?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
            val nameCol = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
            val mimeCol = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
            val dateCol = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED)
            val sizeCol = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
            val durationCol = cursor.getColumnIndex(MediaStore.MediaColumns.DURATION)
            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val item = mutableMapOf<String, Any>(
                    "id" to id,
                    "uri" to ContentUris.withAppendedId(collection, id).toString()
                )
                if (nameCol >= 0) item["name"] = cursor.getString(nameCol) ?: "file"
                if (mimeCol >= 0) item["mime"] = cursor.getString(mimeCol) ?: "application/octet-stream"
                if (dateCol >= 0) item["date"] = cursor.getLong(dateCol)
                if (sizeCol >= 0) item["size"] = cursor.getLong(sizeCol)
                if (durationCol >= 0) {
                    val duration = cursor.getLong(durationCol)
                    if (duration > 0) item["duration"] = duration
                }
                items.add(item)
            }
        }
        return items
    }

    private fun queryAudio(offset: Int, limit: Int): List<Map<String, Any>> {
        val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        val projection = arrayOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.TITLE,
            MediaStore.MediaColumns.ARTIST,
            MediaStore.MediaColumns.DURATION,
            MediaStore.MediaColumns.DATE_ADDED,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.MIME_TYPE
        )
        val selection = if (sdkInt() >= Build.VERSION_CODES.Q) {
            "${MediaStore.MediaColumns.IS_PENDING} = 0"
        } else {
            null
        }
        val items = mutableListOf<Map<String, Any>>()
        queryCursor(collection, projection, selection, offset, limit)?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
            val nameCol = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
            val titleCol = cursor.getColumnIndex(MediaStore.MediaColumns.TITLE)
            val artistCol = cursor.getColumnIndex(MediaStore.MediaColumns.ARTIST)
            val durationCol = cursor.getColumnIndex(MediaStore.MediaColumns.DURATION)
            val dateCol = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED)
            val sizeCol = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
            val mimeCol = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val item = mutableMapOf<String, Any>(
                    "id" to id,
                    "uri" to ContentUris.withAppendedId(collection, id).toString()
                )
                val name = when {
                    nameCol >= 0 && !cursor.getString(nameCol).isNullOrEmpty() -> cursor.getString(nameCol)
                    titleCol >= 0 && !cursor.getString(titleCol).isNullOrEmpty() -> cursor.getString(titleCol)
                    else -> "audio"
                }
                item["name"] = name
                if (artistCol >= 0) {
                    val artist = cursor.getString(artistCol)
                    if (!artist.isNullOrEmpty()) item["artist"] = artist
                }
                if (mimeCol >= 0) item["mime"] = cursor.getString(mimeCol) ?: "audio/*"
                if (dateCol >= 0) item["date"] = cursor.getLong(dateCol)
                if (sizeCol >= 0) item["size"] = cursor.getLong(sizeCol)
                if (durationCol >= 0) {
                    val duration = cursor.getLong(durationCol)
                    if (duration > 0) item["duration"] = duration
                }
                items.add(item)
            }
        }
        return items
    }

    // endregion

    // region downloads

    private fun sanitizeFileName(name: String): String {
        val cleaned = name.replace(Regex("[\\\\/:*?\"<>|]+"), "_").trim()
        return cleaned.ifEmpty { "download" }
    }

    private fun saveToMediaStore(source: File, fileName: String, mimeType: String): Uri {
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
            put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI
        val uri = resolver.insert(collection, values)
            ?: throw IllegalStateException("Failed to create MediaStore entry")
        try {
            resolver.openOutputStream(uri)?.use { output ->
                source.inputStream().use { input -> input.copyTo(output) }
            } ?: throw IllegalStateException("Failed to open MediaStore output")
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
        } catch (e: Exception) {
            resolver.delete(uri, null, null)
            throw e
        }
        return uri
    }

    private fun saveToLegacyDownloads(source: File, fileName: String): Uri {
        val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
        if (!dir.exists() && !dir.mkdirs()) {
            throw IllegalStateException("Cannot create Downloads directory")
        }
        var target = File(dir, fileName)
        if (target.exists()) {
            val dot = fileName.lastIndexOf('.')
            val base = if (dot > 0) fileName.substring(0, dot) else fileName
            val ext = if (dot > 0) fileName.substring(dot) else ""
            var index = 1
            while (target.exists()) {
                target = File(dir, "$base ($index)$ext")
                index++
            }
        }
        source.copyTo(target, overwrite = false)
        return Uri.fromFile(target)
    }

    // endregion

    // region thumbnails

    private fun loadBitmap(uri: Uri, size: Int): Bitmap? {
        if (sdkInt() >= Build.VERSION_CODES.Q) {
            try {
                val bitmap = resolver.loadThumbnail(uri, Size(size, size), null)
                if (bitmap != null) return bitmap
            } catch (e: Exception) {
            }
        }
        val retriever = MediaMetadataRetriever()
        return try {
            retriever.setDataSource(activity, uri)
            val embedded = retriever.embeddedPicture
            val decoded = if (embedded != null) BitmapFactory.decodeByteArray(embedded, 0, embedded.size) else null
            decoded ?: retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        } catch (e: Exception) {
            null
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
    }

    // endregion

    companion object {
        private const val PAGE_SIZE = 60
        private const val MAX_PAGE_SIZE = 200
        private const val THUMBNAIL_SIZE = 256
        private const val MIN_THUMBNAIL_SIZE = 32
        private const val MAX_THUMBNAIL_SIZE = 1024
        private const val THUMBNAIL_QUALITY = 80
        private const val READ_CHUNK_SIZE = 64 * 1024
        private const val MAX_FILE_BYTES = 64L * 1024 * 1024
    }
}
