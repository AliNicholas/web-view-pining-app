package expo.modules.screenpinning

import android.app.ActivityManager
import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private enum class ScreenPinningState(val value: String) {
  UNSUPPORTED("unsupported"),
  NONE("none"),
  PINNED("pinned"),
  LOCKED("locked")
}

private class ScreenPinningStartException(cause: Throwable) :
  CodedException("Unable to start screen pinning.", cause)

private class ScreenPinningStopException(cause: Throwable) :
  CodedException("Unable to stop screen pinning.", cause)

class ExpoScreenPinningModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ExpoScreenPinning")

    AsyncFunction("getScreenPinningStateAsync") {
      getScreenPinningState()
    }

    AsyncFunction("isDeviceSecureAsync") {
      isDeviceSecure()
    }

    AsyncFunction("startScreenPinningAsync") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
        return@AsyncFunction ScreenPinningState.UNSUPPORTED.value
      }

      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()

      try {
        activity.startLockTask()
      } catch (exception: Throwable) {
        throw ScreenPinningStartException(exception)
      }

      return@AsyncFunction getScreenPinningState()
    }

    AsyncFunction("stopScreenPinningAsync") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
        return@AsyncFunction ScreenPinningState.UNSUPPORTED.value
      }

      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()

      if (getScreenPinningState() == ScreenPinningState.NONE.value) {
        return@AsyncFunction ScreenPinningState.NONE.value
      }

      try {
        activity.stopLockTask()
      } catch (exception: Throwable) {
        throw ScreenPinningStopException(exception)
      }

      return@AsyncFunction getScreenPinningState()
    }
  }

  private fun getScreenPinningState(): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
      return ScreenPinningState.UNSUPPORTED.value
    }

    val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager

    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      when (activityManager.lockTaskModeState) {
        ActivityManager.LOCK_TASK_MODE_LOCKED -> ScreenPinningState.LOCKED.value
        ActivityManager.LOCK_TASK_MODE_PINNED -> ScreenPinningState.PINNED.value
        else -> ScreenPinningState.NONE.value
      }
    } else {
      @Suppress("DEPRECATION")
      if (activityManager.isInLockTaskMode) {
        ScreenPinningState.PINNED.value
      } else {
        ScreenPinningState.NONE.value
      }
    }
  }

  private fun isDeviceSecure(): Boolean {
    val keyguardManager = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager

    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      keyguardManager.isDeviceSecure
    } else {
      @Suppress("DEPRECATION")
      keyguardManager.isKeyguardSecure
    }
  }
}
