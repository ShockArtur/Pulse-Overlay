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
        string commandFile = Path.Combine(folder, "Pulse Overlay.cmd");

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
            Environment.SetEnvironmentVariable(
                "ELECTRON_RUN_AS_NODE",
                null,
                EnvironmentVariableTarget.Process
            );

            if (File.Exists(commandFile))
            {
                // Use the known-good portable command file, but hide cmd completely:
                // the user sees only this launcher exe.
                var commandInfo = new ProcessStartInfo
                {
                    FileName = Path.Combine(Environment.SystemDirectory, "cmd.exe"),
                    Arguments = "/d /c \"\"" + commandFile + "\"\"",
                    WorkingDirectory = folder,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden,
                    RedirectStandardInput = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };

                var command = Process.Start(commandInfo);
                if (command != null)
                {
                    command.OutputDataReceived += delegate { };
                    command.ErrorDataReceived += delegate { };
                    command.BeginOutputReadLine();
                    command.BeginErrorReadLine();
                    command.WaitForExit();
                }
                return;
            }

            var startInfo = new ProcessStartInfo
            {
                FileName = executable,
                Arguments = "--no-sandbox --disable-gpu",
                WorkingDirectory = folder,
                UseShellExecute = true
            };
            Process.Start(startInfo);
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
