package tarsier;

import android.app.Application;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Looper;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;

/**
 * Prints the name, version and icon of installed apps, which no adb command offers.
 * Runs on the phone through app_process, reads only, and exits.
 *
 * <p>Arguments: package names, or none for every app. Output, one tab-separated line each:
 * "N package version name" for all apps first, then "I package base64-webp".
 */
public final class AppDetails {
  private static final int ICON_SIZE = 96;

  public static void main(String[] args) throws Exception {
    PrintStream out = new PrintStream(System.out, false, "UTF-8");
    PackageManager pm = systemContext().getPackageManager();

    List<ApplicationInfo> apps = new ArrayList<>();
    if (args.length == 0) {
      apps = pm.getInstalledApplications(PackageManager.MATCH_DISABLED_COMPONENTS);
    } else {
      for (String name : args) {
        try {
          apps.add(pm.getApplicationInfo(name, PackageManager.MATCH_DISABLED_COMPONENTS));
        } catch (PackageManager.NameNotFoundException e) {
          // Uninstalled in the meantime.
        }
      }
    }

    for (ApplicationInfo app : apps) {
      try {
        String version = pm.getPackageInfo(app.packageName, 0).versionName;
        String name = String.valueOf(app.loadLabel(pm));
        out.println("N\t" + app.packageName + "\t" + clean(version) + "\t" + clean(name));
      } catch (Throwable e) {
        // One broken app must not hide the others.
        System.err.println(app.packageName + ": " + e);
      }
    }
    out.flush();

    for (ApplicationInfo app : apps) {
      try {
        out.println("I\t" + app.packageName + "\t" + encode(app.loadUnbadgedIcon(pm)));
        out.flush();
      } catch (Throwable e) {
        // The web app shows a letter instead.
        System.err.println(app.packageName + ": " + e);
      }
    }
    out.flush();
    // Binder threads would keep the process alive.
    System.exit(0);
  }

  private static String clean(String text) {
    return text == null ? "" : text.replaceAll("\\s+", " ").trim();
  }

  private static String encode(Drawable icon) {
    Bitmap bitmap = Bitmap.createBitmap(ICON_SIZE, ICON_SIZE, Bitmap.Config.ARGB_8888);
    icon.setBounds(0, 0, ICON_SIZE, ICON_SIZE);
    icon.draw(new Canvas(bitmap));
    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    bitmap.compress(Bitmap.CompressFormat.WEBP, 85, bytes);
    bitmap.recycle();
    return Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
  }

  /** ActivityThread.systemMain() fails on some phones, so set up only what is needed. */
  private static Context systemContext() throws Exception {
    Looper.prepareMainLooper();
    Class<?> type = Class.forName("android.app.ActivityThread");
    Constructor<?> constructor = type.getDeclaredConstructor();
    constructor.setAccessible(true);
    Object thread = constructor.newInstance();
    set(type, thread, "sCurrentActivityThread", thread);
    set(type, thread, "mSystemThread", true);
    Context context = (Context) type.getDeclaredMethod("getSystemContext").invoke(thread);

    // Adaptive icons read their mask through the current application.
    Application application = new Application();
    set(ContextWrapper.class, application, "mBase", context);
    set(type, thread, "mInitialApplication", application);
    return context;
  }

  private static void set(Class<?> type, Object target, String name, Object value)
      throws Exception {
    Field field = type.getDeclaredField(name);
    field.setAccessible(true);
    field.set(target, value);
  }
}
