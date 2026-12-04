using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class PulseOverlayLauncher
{
    [STAThread]
    private static void Main()
    {
        string folder = AppDomain.CurrentDomain.BaseDirectory;
        string executable = Path.Combine(folder, "Pulse Overlay.exe");

        if (!File.Exists(executable))
        {
            MessageBox.Show(
                "Не найден Pulse Overlay.exe рядом с лаунчером.\n\n" +
                "Запускайте Pulse Overlay Launcher.exe из папки приложения.",
                "Pulse Overlay",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
            return;
        }

        try
        {
            // The DSH shell can export this; it makes Electron run as plain Node.
            // Clear it in our own environment, then let ShellExecute start the GUI
            // process without inheriting a winexe's invalid std handles.
            Environment.SetEnvironmentVariable(
                "ELECTRON_RUN_AS_NODE",
                null,
                EnvironmentVariableTarget.Process
            );

            var startInfo = new ProcessStartInfo
            {
                FileName = executable,
                Arguments = "--no-sandbox --disable-gpu",
                WorkingDirectory = folder,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };

            var child = Process.Start(startInfo);
            if (child != null)
            {
                // Drain redirected streams and stay alive while the GUI runs,
                // otherwise closing the launcher could leave the child with a
                // broken stdout/stderr pipe.
                child.OutputDataReceived += delegate { };
                child.ErrorDataReceived += delegate { };
                child.BeginOutputReadLine();
                child.BeginErrorReadLine();
                child.WaitForExit();
            }
        }
        catch (Exception error)
        {
            MessageBox.Show(
                "Не удалось запустить Pulse Overlay:\n\n" + error.Message,
                "Pulse Overlay",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
        }
    }
}
