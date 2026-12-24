cd /tmp/meshy/rig; export NODE_USE_ENV_PROXY=1
[ -s $1-rigged.glb ] && exit
timeout 500 npm exec --yes --package=meshy-cli@0.4.0 -- meshy rigging create --model-url $1.glb --height-meters $2 --data '{"skeleton_template":"mixamo","include_fingers":true}' > $1.json 2>$1.err
u=$(python3 -c "
import re;s=open('$1.json').read();r=re.findall(r'https://[^\"]*\.glb\?[^\"]*',s);print('\n'.join(r))" | grep -vi "anim\|walk\|run" | head -1)
[ -n "$u" ] && curl -s "$u" -o $1-rigged.glb && ls -la $1-rigged.glb || { echo "$1 FAILED"; tail -c 400 $1.err; head -c 500 $1.json; }
