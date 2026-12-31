#!/bin/sh
# A throwaway Slurm for the stop drill: one host, two Slurm nodes. Use it only
# in a container or virtual machine you can delete. It writes
# /etc/slurm/slurm.conf and starts munged, slurmctld and two slurmd by hand,
# without systemd. Synthetic jobs only.
#
#   sh drill/slurm/rig.sh up        write the config and start the daemons
#   sh drill/slurm/rig.sh restart   stop slurmctld and both slurmd, start them again
#   sh drill/slurm/rig.sh controller-stop | controller-start   the controller alone
#   sh drill/slurm/rig.sh down      end every job, stop the daemons, remove the config
#   sh drill/slurm/rig.sh status    show the daemons and the two partitions
#
# Needs root, and the Ubuntu or Debian packages slurm-wlm and munge. The Slurm
# build must allow several slurmd on one host (scontrol show config prints
# MULTIPLE_SLURMD = Yes). Ubuntu 24.04's build does.
set -eu

CONF=/etc/slurm/slurm.conf
MARK='# Written by drill/slurm/rig.sh. Disposable test rig only.'
HOST=$(hostname -s)
NODES='cov1 prot1'

die() { echo "rig: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die 'run this as root, in a machine you can throw away'
for tool in munged slurmctld slurmd scontrol; do
  command -v "$tool" >/dev/null || die "$tool is not installed (apt-get install slurm-wlm munge)"
done

# Daemons are matched by command line. Ubuntu names the controller's process
# slurmctld-wlm, so a match on the short process name misses it.
alive() { pgrep -f "$1" >/dev/null 2>&1; }
gone() { ! alive "$1"; }
CTLD='^slurmctld( |$)'
STEPD='^slurmstepd'
MUNGED='(^|/)munged( |$)'
slurmd_of() { echo "^slurmd -N $1( |\$)"; }

wait_until() { # wait_until <half seconds> <command...>
  n=$1; shift; i=0
  while ! "$@" >/dev/null 2>&1; do
    i=$((i + 1)); [ $i -lt "$n" ] || return 1; sleep 0.5
  done
}
ours() { [ -f "$CONF" ] && head -1 "$CONF" | grep -qxF "$MARK"; }
partitions() { scontrol --oneliner show partition | sed -E 's/^PartitionName=([^ ]+).* State=([A-Z]+).*/\1 \2/'; }

write_conf() {
  # Never touch a configuration this script did not write.
  if [ -f "$CONF" ] && ! ours; then die "$CONF exists and is not ours. Refusing to replace it."; fi
  mkdir -p /etc/slurm /var/spool/slurmctld /var/log/slurm
  cat > "$CONF" <<EOF
$MARK
ClusterName=drill
SlurmctldHost=$HOST
AuthType=auth/munge
CredType=cred/munge
SlurmUser=root
SlurmdUser=root
SlurmctldPidFile=/run/slurmctld.pid
SlurmdPidFile=/run/slurmd.%n.pid
SlurmctldLogFile=/var/log/slurm/slurmctld.log
SlurmdLogFile=/var/log/slurm/slurmd.%n.log
StateSaveLocation=/var/spool/slurmctld
SlurmdSpoolDir=/var/spool/slurmd.%n
ProctrackType=proctrack/linuxproc
TaskPlugin=task/none
MpiDefault=none
SelectType=select/cons_tres
SelectTypeParameters=CR_Core
SchedulerType=sched/backfill
# How often the scheduling passes run, and how long a job gets between SIGTERM
# and SIGKILL. Production values are usually 60, 30 and 30 seconds. On this
# build only the backfill pass starts jobs, so it runs every second here.
SchedulerParameters=sched_interval=2,bf_interval=1,bf_resolution=1
KillWait=3
ReturnToService=2
# Job slots are declared, not detected. The jobs only sleep and write.
SlurmdParameters=config_overrides
NodeName=cov1  NodeHostname=$HOST NodeAddr=127.0.0.1 Port=17011 Sockets=1 CoresPerSocket=1 ThreadsPerCore=1 State=UNKNOWN
NodeName=prot1 NodeHostname=$HOST NodeAddr=127.0.0.1 Port=17012 Sockets=1 CoresPerSocket=2 ThreadsPerCore=1 State=UNKNOWN
# Covered work has its own node and no permission by default. A lease opens
# the partition, and "scontrol reconfigure" falls back to DOWN. One slot, so
# covered jobs queue behind each other.
PartitionName=covered   Nodes=cov1  State=DOWN DefaultTime=1 MaxTime=1440
PartitionName=protected Nodes=prot1 State=UP   MaxTime=INFINITE Default=YES
EOF
}

start_munge() {
  [ -f /etc/munge/munge.key ] || die '/etc/munge/munge.key is missing'
  if gone "$MUNGED"; then
    mkdir -p /run/munge /var/log/munge /var/lib/munge
    chown munge:munge /run/munge /var/log/munge /var/lib/munge
    runuser -u munge -- /usr/sbin/munged
  fi
  wait_until 20 test -S /run/munge/munge.socket.2 || die 'munged did not open its socket'
}

ready() {
  scontrol ping 2>/dev/null | grep -q ' UP' || return 1
  for node in $NODES; do
    scontrol show node "$node" 2>/dev/null | grep -Eq 'State=(IDLE|MIXED|ALLOCATED|RESERVED|MAINT)' || return 1
  done
}

start_slurm() {
  alive "$CTLD" || slurmctld
  for node in $NODES; do
    alive "$(slurmd_of "$node")" || slurmd -N "$node"
  done
  # Wait until the controller answers and both nodes have registered.
  wait_until 60 ready || die 'slurmctld or slurmd did not come up. See /var/log/slurm/.'
}

stop_slurm() {
  for node in $NODES; do
    pkill -TERM -f "$(slurmd_of "$node")" 2>/dev/null || true
    wait_until 40 gone "$(slurmd_of "$node")" || die "slurmd for $node did not stop"
  done
  pkill -TERM -f "$CTLD" 2>/dev/null || true
  wait_until 40 gone "$CTLD" || die 'slurmctld did not stop'
}

case "${1:-}" in
  up)
    if gone "$CTLD" && alive "$STEPD"; then die 'job steps from an earlier run are still alive. Run "down" first.'; fi
    write_conf; start_munge; start_slurm
    partitions ;;
  restart)
    ours || die "$CONF is not ours"
    # State is kept: no -c. Jobs that are running keep running under slurmstepd.
    stop_slurm; start_slurm ;;
  controller-stop)
    ours || die "$CONF is not ours"
    pkill -TERM -f "$CTLD" 2>/dev/null || true
    wait_until 40 gone "$CTLD" || die 'slurmctld did not stop' ;;
  controller-start)
    ours || die "$CONF is not ours"
    start_slurm ;;
  down)
    ours || die "$CONF is not ours"
    # Let the daemons end every job themselves, so that no job step outlives
    # them and reports to the next controller under a reused job number.
    for state in PENDING RUNNING SUSPENDED; do scancel --state=$state 2>/dev/null || true; done
    wait_until 40 gone "$STEPD" || true
    stop_slurm
    if alive "$STEPD"; then
      for pid in $(pgrep -f "$STEPD"); do pkill -KILL -P "$pid" 2>/dev/null || true; done
      pkill -KILL -f "$STEPD" 2>/dev/null || true
      wait_until 20 gone "$STEPD" || die 'a job step did not stop'
    fi
    pkill -TERM -f "$MUNGED" 2>/dev/null || true
    wait_until 20 gone "$MUNGED" || die 'munged did not stop'
    rm -f "$CONF"
    rm -rf /var/spool/slurmctld
    for node in $NODES; do rm -rf "/var/spool/slurmd.$node"; done ;;
  status)
    if alive "$MUNGED"; then echo 'munged running'; else echo 'munged stopped'; fi
    if alive "$CTLD"; then echo 'slurmctld running'; else echo 'slurmctld stopped'; fi
    for node in $NODES; do
      if alive "$(slurmd_of "$node")"; then echo "slurmd $node running"; else echo "slurmd $node stopped"; fi
    done
    partitions 2>/dev/null || true ;;
  *) die 'usage: rig.sh up|restart|controller-stop|controller-start|down|status' ;;
esac
